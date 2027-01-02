using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace VibeScript.Api.Services;

public sealed record TextTypoIssue(
    string BadPhrase,
    string? SuggestedFix,
    string Reason);

/// <summary>
/// Kiểm tra âm tiết tiếng Việt (phonotactic + OOV) và gắn nhãn nghi vấn [?] cho đầu ra Whisper.
/// </summary>
public static partial class VietnameseSyllableValidator
{
    public const string UncertainMarker = "[?]";

    private enum ToneKind
    {
        None = 0,
        Acute = 1,      // sắc (´)
        Grave = 2,      // huyền (`)
        HookAbove = 3,  // hỏi (?)
        Tilde = 4,      // ngã (~)
        DotBelow = 5    // nặng (.)
    }

    // Các âm đầu hợp lệ trong tiếng Việt (đặt âm dài hơn trước để match greedy)
    private static readonly string[] ValidOnsets =
    {
        "ngh", "ng", "gh", "gi", "ch", "kh", "nh", "ph", "qu", "th", "tr",
        "b", "c", "d", "đ", "g", "h", "k", "l", "m", "n", "p", "r", "s", "t", "v", "x"
    };

    // Tập hợp tất cả vần (âm chính + âm cuối, đã bỏ dấu thanh) hợp lệ trong tiếng Việt
    private static readonly HashSet<string> ValidRimes = new(StringComparer.Ordinal)
    {
        // Âm tiết mở (không âm cuối)
        "a", "e", "ê", "i", "y", "o", "ô", "ơ", "u", "ư",
        "ai", "ao", "au", "âu", "ay", "ây",
        "eo", "êu",
        "ia", "iê", "iêu", "iu",
        "oa", "oai", "oao", "oay", "oe", "oeo", "oi", "ôi", "ơi",
        "ua", "uây", "uê", "ui", "ưi", "uô", "uôi", "uơ", "ưa", "ươ", "ươi", "ươu", "ưu",
        "uy", "uya", "uyê", "uyu",
        "ya", "yê", "yêu",

        // Âm tiết khép với c, ch, m, n, ng, nh, p, t
        "ac", "ach", "am", "an", "ang", "anh", "ap", "at",
        "ăc", "ăm", "ăn", "ăng", "ăp", "ăt",
        "âc", "âm", "ân", "âng", "âp", "ât",
        "ec", "em", "en", "eng", "ep", "et",
        "êch", "êm", "ên", "ênh", "êp", "êt",
        "ich", "im", "in", "inh", "ip", "it",
        "iêc", "iêm", "iên", "iêng", "iêp", "iêt",
        "oc", "om", "on", "ong", "op", "ot", "ooc", "oong",
        "ôc", "ôm", "ôn", "ông", "ôp", "ôt",
        "ơm", "ơn", "ơp", "ơt",
        "oac", "oach", "oam", "oan", "oang", "oanh", "oap", "oat",
        "oăc", "oăm", "oăn", "oăng", "oăt",
        "oem", "oen", "oet",
        "uc", "um", "un", "ung", "up", "ut",
        "ưc", "ưm", "ưn", "ưng", "ưp", "ưt",
        "uân", "uâng", "uât",
        "uêch", "uên", "uênh", "uêt",
        "uôc", "uôm", "uôn", "uông", "uôt",
        "ươc", "ươm", "ươn", "ương", "ươp", "ươt",
        "uych", "uym", "uyn", "uynh", "uyp", "uyt", "uyên", "uyêt",
        "yêm", "yên", "yêng", "yêt"
    };

    private static readonly string[] StopCodas = { "ch", "c", "p", "t" };

    // Whitelist từ tiếng Anh / thán từ âm nhạc rất phổ biến trong nhạc Việt hiện đại (tránh gắn [?] oan)
    private static readonly HashSet<string> CommonMusicEnglishWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "oh", "ooh", "ah", "aah", "eh", "uh", "yeah", "yea", "yay", "ha", "haha", "hmm", "hm",
        "la", "na", "da", "do", "sha", "ba", "woah", "whoa", "hey", "hi", "hello", "bye", "goodbye",
        "ok", "okay", "baby", "babe", "love", "lovely", "lover", "you", "your", "yours", "me", "my",
        "mine", "we", "us", "our", "he", "him", "his", "she", "her", "they", "them", "their", "it", "its",
        "i", "am", "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
        "does", "did", "done", "will", "would", "can", "could", "should", "must", "may", "might",
        "don't", "can't", "won't", "didn't", "isn't", "aren't", "i'm", "you're", "it's", "that's", "we're",
        "no", "yes", "not", "so", "go", "going", "gone", "come", "coming", "came",
        "say", "said", "tell", "told", "know", "knew", "think", "thought", "feel", "feeling", "felt",
        "see", "saw", "look", "looking", "hear", "heard", "wait", "waiting", "stay", "staying",
        "keep", "keeping", "hold", "holding", "give", "take", "make", "made", "let", "want", "need",
        "like", "miss", "missing", "kiss", "kissing", "cry", "crying", "fly", "flying", "try", "trying",
        "die", "dying", "live", "living", "fall", "falling", "run", "running", "move", "stop", "start",
        "sofa", "remix", "live", "chill", "vibe", "vibes", "flow", "beat", "rap", "pop", "rock", "jazz",
        "dj", "mc", "mv", "tv", "show", "star", "stars", "music", "song", "songs", "sing", "singing", "dance",
        "time", "times", "life", "day", "days", "night", "nights", "tonight", "today", "tomorrow", "morning",
        "light", "dark", "sky", "rain", "wind", "sun", "moon", "fire", "ice", "sea", "ocean", "world",
        "way", "away", "here", "there", "now", "then", "when", "where", "who", "why", "what", "how",
        "with", "from", "for", "and", "or", "but", "the", "this", "that", "all", "only", "just", "still",
        "even", "too", "also", "more", "much", "very", "never", "ever", "always", "every", "everything",
        "someone", "something", "nothing", "nobody", "everybody", "forever", "together", "again", "already",
        "heart", "soul", "mind", "eyes", "smile", "tears", "hand", "hands", "home", "alone", "lonely", "sorry",
        "happy", "sad", "good", "best", "better", "bad", "new", "old", "young", "true", "real", "right", "wrong",
        "fast", "slow", "high", "low", "deep", "long", "short", "hard", "soft", "sweet", "warm", "cool", "cold",
        "broken", "fade", "faded", "shine", "shining", "dream", "dreams", "dreaming", "memory", "memories",
        "story", "mirror", "shadow", "silence", "sound", "voice", "heaven", "angel", "girl", "boy", "man", "one", "two",
        "in", "on", "at", "to", "of", "by", "as", "if", "up", "down", "out", "about", "some", "get", "got", "put",
        "wanna", "gonna", "gon", "cuz", "city", "bottle", "wine", "ready", "nine", "things", "enough"
    };

    // B.1: Whitelist từ mượn phổ biến trong tiếng Việt (viết liền hoặc không dấu thanh) để không bị gắn nhầm lỗi âm tiết
    private static readonly HashSet<string> CommonVietnameseLoanwords = new(StringComparer.OrdinalIgnoreCase)
    {
        "vali", "tivi", "ti-vi", "radio", "rađio", "piano", "guitar", "ghita", "video", "cafe", "ca-fe",
        "taxi", "sofa", "karaoke", "micro", "email", "wifi", "clip", "album", "studio", "podcast",
        "alo", "balo", "oto", "môtô", "xíchlô", "patê", "pate", "socola", "sôcôla", "cacao", "bida",
        "banh", "gala", "salon", "menu", "combo", "pizza", "pasta", "steak", "soda", "cocktail",
        "latte", "mocha", "espresso", "cappuccino", "barista", "bistro", "neon", "camera", "photo",
        "poster", "vitamin", "protein", "axit", "oxi", "nitơ", "caosu", "gas", "ga", "kem", "pin",
        "sim", "vip", "tour", "show", "idol", "fan", "hit", "trend", "web", "app", "file", "slide",
        "bar", "pub", "shop", "size", "style", "vest", "jeans", "sandal", "boots", "salad"
    };

    [GeneratedRegex(@"^[\p{P}\p{S}]*(?<core>.*?)[\p{P}\p{S}]*$", RegexOptions.CultureInvariant)]
    private static partial Regex PunctuationTrimRegex();

    [GeneratedRegex(@"^[\p{N}]+$", RegexOptions.CultureInvariant)]
    private static partial Regex PureDigitsRegex();

    /// <summary>
    /// Đánh giá một dòng Whisper: nếu có &gt;= 2 âm tiết OOV/bất thường HOẶC &gt; 25% từ ngoài từ điển,
    /// gắn [?] vào ngay sau các cụm từ nghi vấn trên dòng đó.
    /// </summary>
    public static string AnnotateUncertainWhisperLines(string text, out int flaggedLineCount, out List<string> suspiciousPhrases)
    {
        flaggedLineCount = 0;
        suspiciousPhrases = new List<string>();
        if (string.IsNullOrWhiteSpace(text)) return text ?? string.Empty;

        var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
        var resultLines = new List<string>(lines.Length);
        var seenPhrases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line))
            {
                resultLines.Add(string.Empty);
                continue;
            }

            // Giữ nguyên dòng chỉ gồm [?]
            if (line == UncertainMarker)
            {
                resultLines.Add(line);
                continue;
            }

            var tokens = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var lexicalIndices = new List<int>();
            var oovFlags = new bool[tokens.Length];
            int oovCount = 0;

            for (int i = 0; i < tokens.Length; i++)
            {
                var token = tokens[i];
                if (token == UncertainMarker) continue;

                var core = ExtractCoreToken(token);
                if (string.IsNullOrEmpty(core) || PureDigitsRegex().IsMatch(core))
                {
                    continue;
                }

                lexicalIndices.Add(i);
                if (!IsValidVietnameseOrCommonToken(core))
                {
                    oovFlags[i] = true;
                    oovCount++;
                }
            }

            if (lexicalIndices.Count == 0 || oovCount == 0)
            {
                resultLines.Add(line);
                continue;
            }

            double oovRatio = oovCount / (double)lexicalIndices.Count;
            bool shouldFlagLine = oovCount >= 2 || oovRatio > 0.25;
            if (!shouldFlagLine)
            {
                resultLines.Add(line);
                continue;
            }

            flaggedLineCount++;

            // Nhóm các token OOV liên tiếp (cho phép tối đa 1 token nối giữa hai từ OOV để giữ nguyên cụm nghi vấn tự nhiên)
            var annotatedTokens = new List<string>(tokens.Length + 4);
            var phraseBuilder = new List<string>();

            for (int i = 0; i < tokens.Length; i++)
            {
                annotatedTokens.Add(tokens[i]);

                if (oovFlags[i])
                {
                    var core = ExtractCoreToken(tokens[i]);
                    if (!string.IsNullOrEmpty(core))
                    {
                        phraseBuilder.Add(core);
                    }

                    bool nextAlsoOov = i + 1 < tokens.Length && oovFlags[i + 1];
                    bool bridgeToNextOov = i + 2 < tokens.Length && !oovFlags[i + 1] && oovFlags[i + 2] && tokens[i + 1] != UncertainMarker;
                    if (!nextAlsoOov && !bridgeToNextOov)
                    {
                        if (annotatedTokens[^1] != UncertainMarker &&
                            (i + 1 >= tokens.Length || tokens[i + 1] != UncertainMarker))
                        {
                            annotatedTokens.Add(UncertainMarker);
                        }

                        if (phraseBuilder.Count > 0)
                        {
                            var phrase = string.Join(" ", phraseBuilder);
                            if (seenPhrases.Add(phrase))
                            {
                                suspiciousPhrases.Add(phrase);
                            }
                            phraseBuilder.Clear();
                        }
                    }
                }
                else if (phraseBuilder.Count > 0)
                {
                    // Token nối nằm giữa 2 token OOV -> giữ trong cụm nghi vấn
                    var bridgeCore = ExtractCoreToken(tokens[i]);
                    if (!string.IsNullOrEmpty(bridgeCore))
                    {
                        phraseBuilder.Add(bridgeCore);
                    }
                }
            }

            if (phraseBuilder.Count > 0)
            {
                var phrase = string.Join(" ", phraseBuilder);
                if (seenPhrases.Add(phrase))
                {
                    suspiciousPhrases.Add(phrase);
                }
            }

            var annotatedLine = string.Join(" ", annotatedTokens);
            // Tránh lặp "[?] [?]"
            annotatedLine = Regex.Replace(annotatedLine, @"(?:\[\?\]\s*){2,}", $"{UncertainMarker} ").Trim();
            resultLines.Add(annotatedLine);
        }

        return string.Join(Environment.NewLine, resultLines);
    }

    /// <summary>
    /// Trích xuất các cụm từ chứa âm tiết OOV/bất thường từ văn bản (phục vụ kiểm tra Step 1).
    /// </summary>
    public static List<string> ExtractSuspiciousPhrases(string text)
    {
        AnnotateUncertainWhisperLines(text, out _, out var phrases);
        return phrases;
    }

    public static bool HasAbnormalSyllables(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return false;

        foreach (var rawToken in text.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
        {
            if (rawToken == UncertainMarker) continue;
            var core = ExtractCoreToken(rawToken);
            if (string.IsNullOrEmpty(core) || PureDigitsRegex().IsMatch(core)) continue;
            if (!IsValidVietnameseOrCommonToken(core)) return true;
        }

        return false;
    }

    /// <summary>
    /// Kiểm tra một từ đơn (có thể có gạch nối ghép) có phải là âm tiết tiếng Việt hợp lệ hoặc từ tiếng Anh âm nhạc phổ biến không.
    /// </summary>
    public static bool IsValidVietnameseOrCommonToken(string rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return true;

        var core = ExtractCoreToken(rawToken);
        if (string.IsNullOrEmpty(core) || PureDigitsRegex().IsMatch(core)) return true;

        if (CommonMusicEnglishWords.Contains(core) || CommonVietnameseLoanwords.Contains(core)) return true;

        // Cho phép từ ghép có dấu gạch nối (ví dụ: "bình-yên", "check-in") nếu từng phần hợp lệ
        if (core.Contains('-'))
        {
            var parts = core.Split('-', StringSplitOptions.RemoveEmptyEntries);
            return parts.Length > 0 && parts.All(IsValidSingleSyllable);
        }

        return IsValidSingleSyllable(core);
    }

    public static bool IsPureVietnameseSyllable(string rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return false;
        var core = ExtractCoreToken(rawToken);
        if (string.IsNullOrEmpty(core) || PureDigitsRegex().IsMatch(core)) return false;

        if (CommonVietnameseLoanwords.Contains(core)) return true;

        bool IsSinglePure(string s)
        {
            var normalizedC = s.Trim().Normalize(NormalizationForm.FormC).ToLowerInvariant();
            if (CommonVietnameseLoanwords.Contains(normalizedC)) return true;
            if (normalizedC.Length > 8) return false;
            if (!DecomposeVietnameseSyllable(normalizedC, out var basePlain, out var tone, out var hasNonVi) ||
                hasNonVi || string.IsNullOrEmpty(basePlain))
            {
                return false;
            }
            return MatchesVietnamesePhonotactics(basePlain, tone);
        }

        if (core.Contains('-'))
        {
            var parts = core.Split('-', StringSplitOptions.RemoveEmptyEntries);
            return parts.Length > 0 && parts.All(IsSinglePure);
        }

        return IsSinglePure(core);
    }

    /// <summary>
    /// C.1: Chỉ chạy kiểm tra OOV tiếng Việt trên dòng có đa số token là âm tiết tiếng Việt;
    /// bỏ qua dòng có &gt;= 70% token tiếng Anh hợp lệ.
    /// </summary>
    public static bool ShouldRunVietnameseOovOnLine(string? line)
    {
        if (string.IsNullOrWhiteSpace(line)) return false;
        var tokens = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        int lexicalCount = 0;
        int viSyllableCount = 0;
        int validEnCount = 0;
        int strictNonViEnCount = 0;
        int viDiacriticCount = 0;

        foreach (var rawTok in tokens)
        {
            if (rawTok == UncertainMarker) continue;
            var core = ExtractCoreToken(rawTok);
            if (string.IsNullOrEmpty(core) || PureDigitsRegex().IsMatch(core)) continue;

            lexicalCount++;
            if (IsPureVietnameseSyllable(core))
            {
                viSyllableCount++;
            }

            if (Regex.IsMatch(core, @"[đĐăâêôơưĂÂÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởợỡùúủũụừứửữựỳýỷỹỵ]", RegexOptions.IgnoreCase))
            {
                viDiacriticCount++;
                continue;
            }

            if (Regex.IsMatch(core, @"^[A-Za-z'’-]{1,24}$"))
            {
                var lettersOnly = core.Replace("'", string.Empty).Replace("’", string.Empty).Replace("-", string.Empty);
                bool validShape = lettersOnly.Length < 3 || Regex.IsMatch(lettersOnly, @"[aeiouyAEIOUY]");
                if (validShape && !Regex.IsMatch(lettersOnly.ToLowerInvariant(), @"([a-z])\1\1"))
                {
                    bool pureVi = IsPureVietnameseSyllable(core);
                    if (!pureVi)
                    {
                        strictNonViEnCount++;
                        validEnCount++;
                    }
                    else if (CommonMusicEnglishWords.Contains(core))
                    {
                        validEnCount++;
                    }
                }
            }
        }

        if (lexicalCount == 0) return false;
        double enRatio = validEnCount / (double)lexicalCount;
        if (viDiacriticCount == 0 && enRatio >= 0.70 && (strictNonViEnCount >= 1 || lexicalCount >= 2))
        {
            return false;
        }

        return viSyllableCount * 2 > lexicalCount;
    }

    public static bool IsValidEnglishLineOrPhrase(string? text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Contains(UncertainMarker, StringComparison.Ordinal))
        {
            return false;
        }
        return !ShouldRunVietnameseOovOnLine(text) &&
               Regex.IsMatch(text, @"[A-Za-z]") &&
               !Regex.IsMatch(text, @"[đĐăâêôơưĂÂÊÔƠƯ]");
    }

    public static HashSet<string> ExtractWordTokens(params string?[] texts)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var t in texts)
        {
            if (string.IsNullOrWhiteSpace(t)) continue;
            foreach (Match m in Regex.Matches(t, @"[\p{L}\p{N}]+"))
            {
                set.Add(m.Value);
            }
        }
        return set;
    }

    public static List<(int Start, int End)> FindQuotedSpans(string? text)
    {
        var spans = new List<(int Start, int End)>();
        if (string.IsNullOrWhiteSpace(text)) return spans;

        foreach (var pattern in new[]
        {
            @"""([^""\r\n]{1,120})""",
            @"“([^”\r\n]{1,120})”",
            @"‘([^’\r\n]{1,120})’",
            @"(?<!\p{L})'([^'\r\n]{1,120})'(?!\p{L})"
        })
        {
            foreach (Match m in Regex.Matches(text, pattern))
            {
                spans.Add((m.Index, m.Index + m.Length));
            }
        }
        return spans;
    }

    private static bool IsValidSingleSyllable(string syllable)
    {
        if (string.IsNullOrWhiteSpace(syllable)) return true;

        var normalizedC = syllable.Trim().Normalize(NormalizationForm.FormC).ToLowerInvariant();
        if (CommonMusicEnglishWords.Contains(normalizedC) || CommonVietnameseLoanwords.Contains(normalizedC)) return true;

        // Loại ngay từ có chữ số xen kẽ hoặc ký tự ngoài bảng chữ cái tiếng Việt chuẩn
        if (normalizedC.Length > 8) return false; // Âm tiết tiếng Việt dài nhất là "nghiêng" (7 ký tự)

        if (!DecomposeVietnameseSyllable(normalizedC, out var basePlain, out var tone, out var hasNonVietnameseChars))
        {
            return false;
        }

        if (hasNonVietnameseChars || string.IsNullOrEmpty(basePlain))
        {
            return false;
        }

        return MatchesVietnamesePhonotactics(basePlain, tone);
    }

    private static bool MatchesVietnamesePhonotactics(string basePlain, ToneKind tone)
    {
        // Trường hợp đặc biệt bắt đầu bằng "gi" ("gì", "gìn", "giết", "gió", "giữ", "gia"...)
        if (basePlain.StartsWith("gi", StringComparison.Ordinal))
        {
            var afterGi = basePlain[2..];
            // 1) Coi 'gi' là âm đầu 'g' + 'i...' (gì, gìn, giết, giếng...)
            var asGWithI = "i" + afterGi;
            if (IsValidRimeWithTone(asGWithI, tone))
            {
                return true;
            }

            // 2) Coi 'gi' là âm đầu 'gi' + vần còn lại (giá, giờ, giữ, giăng, giương...)
            if (!string.IsNullOrEmpty(afterGi) && IsValidRimeWithTone(afterGi, tone))
            {
                return true;
            }

            return false;
        }

        // Thử ghép âm đầu dài nhất khớp ở đầu từ
        string onset = string.Empty;
        string rime = basePlain;
        foreach (var candidateOnset in ValidOnsets)
        {
            if (basePlain.StartsWith(candidateOnset, StringComparison.Ordinal))
            {
                onset = candidateOnset;
                rime = basePlain[candidateOnset.Length..];
                break;
            }
        }

        if (string.IsNullOrEmpty(rime))
        {
            return false;
        }

        // Trường hợp âm đầu "qu" (quà, quên, quý, quốc, quẩn, quanh, quỳnh...)
        if (onset == "qu")
        {
            if (rime.Length > 0 && (rime[0] == 'u' || rime[0] == 'ư'))
            {
                return false; // Không viết "quu..."
            }

            // Vần sau "qu" tương ứng vần bắt đầu bằng 'u' (ví dụ qu + ôc -> uôc; qu + ân -> uân; qu + êt -> uêt; qu + y -> uy)
            var uPrefixedRime = "u" + rime;
            if (IsValidRimeWithTone(uPrefixedRime, tone))
            {
                return true;
            }

            // Hoặc các vần oa/oă/oe dùng 'qu' -> qua, quà, quên, quắt... (cũng kiểm qua rime trực tiếp với a, ă, â, e, ê, i, y, o)
            if (rime[0] is 'a' or 'ă' or 'â' or 'e' or 'ê' or 'i' or 'y' or 'o' && IsValidRimeWithTone(rime, tone))
            {
                return true;
            }

            return false;
        }

        // Luật chính tả âm đầu:
        // k, gh, ngh chỉ đứng trước e, ê, i, y
        char firstRimeChar = rime[0];
        if (onset is "k" or "gh" or "ngh")
        {
            if (firstRimeChar is not ('e' or 'ê' or 'i' or 'y'))
            {
                return false;
            }
        }
        // c, g, ng KHÔNG đứng trước e, ê, i, y
        else if (onset is "c" or "g" or "ng")
        {
            if (firstRimeChar is 'e' or 'ê' or 'i' or 'y')
            {
                return false;
            }
        }

        return IsValidRimeWithTone(rime, tone);
    }

    private static bool IsValidRimeWithTone(string rime, ToneKind tone)
    {
        if (!ValidRimes.Contains(rime))
        {
            return false;
        }

        // Vần kết thúc bằng c, ch, p, t CHỈ được mang thanh sắc hoặc nặng
        bool endsWithStop = StopCodas.Any(coda => rime.EndsWith(coda, StringComparison.Ordinal));
        if (endsWithStop && tone is not (ToneKind.Acute or ToneKind.DotBelow))
        {
            return false;
        }

        return true;
    }

    private static bool DecomposeVietnameseSyllable(
        string lowerFormC,
        out string basePlain,
        out ToneKind tone,
        out bool hasNonVietnameseChars)
    {
        basePlain = string.Empty;
        tone = ToneKind.None;
        hasNonVietnameseChars = false;

        int toneCount = 0;
        var formD = lowerFormC.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(formD.Length);

        foreach (var ch in formD)
        {
            switch (ch)
            {
                case '\u0301': // sắc
                    tone = ToneKind.Acute;
                    toneCount++;
                    break;
                case '\u0300': // huyền
                    tone = ToneKind.Grave;
                    toneCount++;
                    break;
                case '\u0309': // hỏi
                    tone = ToneKind.HookAbove;
                    toneCount++;
                    break;
                case '\u0303': // ngã
                    tone = ToneKind.Tilde;
                    toneCount++;
                    break;
                case '\u0323': // nặng
                    tone = ToneKind.DotBelow;
                    toneCount++;
                    break;
                case '\u0306': // ă (breve)
                case '\u0302': // â/ê/ô (circumflex)
                case '\u031B': // ơ/ư (horn)
                    sb.Append(ch);
                    break;
                default:
                    if (ch is 'f' or 'j' or 'w' or 'z' || ch == 'đ' || (ch >= 'a' && ch <= 'z'))
                    {
                        if (ch is 'f' or 'j' or 'w' or 'z')
                        {
                            hasNonVietnameseChars = true;
                            return false;
                        }
                        sb.Append(ch);
                    }
                    else
                    {
                        hasNonVietnameseChars = true;
                        return false;
                    }
                    break;
            }
        }

        if (toneCount > 1)
        {
            return false;
        }

        basePlain = sb.ToString().Normalize(NormalizationForm.FormC);
        return true;
    }

    private static readonly (string Pattern, string BadDisplay, string SuggestedFix, string Reason)[] ContextTypoRules =
    {
        (@"\btrống\s+v\s+trải\b", "trống v trải", "trống trải", "mảnh ký tự thừa 'v' trong 'trống v trải'"),
        (@"\bph\s+phấn\s+khởi\b", "ph phấn khởi", "phấn khởi", "mảnh chữ cụt 'ph' lặp trước 'phấn khởi'"),
        (@"(?:(?:gió|lạnh|mưa|mây|nắng|chiều)[^.,!?\r\n]{0,20}\s+)?\blừa\s+qua\b", "lừa qua", "lùa qua", "lỗi dấu thanh theo ngữ cảnh ('lừa qua' -> 'lùa qua')"),
        (@"\bdi\s+vãng\b", "di vãng", "dĩ vãng", "lỗi thanh điệu ('di vãng' -> 'dĩ vãng')"),
        (@"\bđẹp\s+đẻ\b", "đẹp đẻ", "đẹp đẽ", "lỗi chính tả ('đẹp đẻ' -> 'đẹp đẽ')"),
        (@"\bsuôn\s+sẽ\b", "suôn sẽ", "suôn sẻ", "lỗi chính tả ('suôn sẽ' -> 'suôn sẻ')"),
        (@"\bchỉnh\s+chu\b", "chỉnh chu", "chỉn chu", "lỗi chính tả ('chỉnh chu' -> 'chỉn chu')"),
        (@"\bsáng\s+lạng\b", "sáng lạng", "xán lạn", "lỗi chính tả ('sáng lạng' -> 'xán lạn')")
    };

    private static readonly HashSet<string> ConsonantOnlyOnsets = new(ValidOnsets, StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// Quét văn bản tiếng Việt tìm âm tiết bất thường, mảnh chữ cụt ("v", "ph") và lỗi chính tả theo ngữ cảnh ("lừa qua").
    /// </summary>
    public static List<TextTypoIssue> InspectVietnameseText(string? text, IReadOnlySet<string>? allowedQuotedTokens = null)
    {
        var issues = new List<TextTypoIssue>();
        if (string.IsNullOrWhiteSpace(text)) return issues;

        var coveredSpans = new List<(int Start, int End)>();
        var seenPhrases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var quotedSpans = allowedQuotedTokens is { Count: > 0 } ? FindQuotedSpans(text) : new List<(int Start, int End)>();

        bool IsSpanAllowedByQuotes(int start, int end, string matchedText)
        {
            if (allowedQuotedTokens is not { Count: > 0 } || quotedSpans.Count == 0) return false;
            if (!quotedSpans.Any(q => start >= q.Start && end <= q.End)) return false;
            var tokens = Regex.Matches(matchedText, @"[\p{L}\p{N}]+");
            return tokens.Count > 0 && tokens.Cast<Match>().All(tm => allowedQuotedTokens.Contains(tm.Value));
        }

        // 1. Quét các lỗi cụm từ theo ngữ cảnh và mảnh cụt ghép cặp
        foreach (var (pattern, _, suggestedFix, reason) in ContextTypoRules)
        {
            foreach (Match m in Regex.Matches(text, pattern, RegexOptions.IgnoreCase))
            {
                // Riêng rule "lừa qua" cần lấy đúng phần "lừa qua" ở cuối match để không cắt nhầm phần ngữ cảnh phía trước
                var badSlice = pattern.Contains(@"\blừa\s+qua\b", StringComparison.Ordinal)
                    ? Regex.Match(m.Value, @"\blừa\s+qua\b", RegexOptions.IgnoreCase)
                    : m;

                var start = pattern.Contains(@"\blừa\s+qua\b", StringComparison.Ordinal)
                    ? m.Index + badSlice.Index
                    : m.Index;
                var length = badSlice.Length;
                var value = badSlice.Value.Trim();

                if (IsSpanAllowedByQuotes(start, start + length, value))
                {
                    continue;
                }

                coveredSpans.Add((start, start + length));
                if (seenPhrases.Add(value))
                {
                    issues.Add(new TextTypoIssue(value, suggestedFix, reason));
                }
            }
        }

        // 2. Quét từng âm tiết đơn bằng IsValidVietnameseOrCommonToken
        var wordMatches = Regex.Matches(text, @"\b[\p{L}]+\b");
        for (int i = 0; i < wordMatches.Count; i++)
        {
            var m = wordMatches[i];
            int tokenStart = m.Index;
            int tokenEnd = m.Index + m.Length;
            if (coveredSpans.Any(s => tokenStart >= s.Start && tokenEnd <= s.End))
            {
                continue;
            }

            var token = m.Value;
            if (IsSpanAllowedByQuotes(tokenStart, tokenEnd, token))
            {
                continue;
            }
            if (IsValidVietnameseOrCommonToken(token))
            {
                continue;
            }

            // Bỏ qua chữ cái viết hoa đơn lẻ theo dạng viết tắt kiểu "A." nếu có
            if (token.Length == 1 && char.IsUpper(token[0]) &&
                tokenEnd < text.Length && text[tokenEnd] == '.')
            {
                continue;
            }

            var lowerToken = token.ToLowerInvariant();
            string? suggested = null;
            string reason = "âm tiết tiếng Việt không hợp lệ hoặc sai ghép dấu";

            // Mảnh phụ âm cụt không có nguyên âm ("v", "ph", "ch", "tr"...) -> gợi ý xóa mảnh cụt
            if (ConsonantOnlyOnsets.Contains(lowerToken))
            {
                suggested = string.Empty;
                reason = $"mảnh chữ cụt '{token}' thiếu nguyên âm";
            }

            if (seenPhrases.Add(token))
            {
                issues.Add(new TextTypoIssue(token, suggested, reason));
            }
        }

        return issues;
    }

    public static string FormatTypoIssuesForRetryPrompt(IReadOnlyList<TextTypoIssue> issues)
    {
        return string.Join("; ", issues.Select(issue =>
            issue.SuggestedFix switch
            {
                null => $"'{issue.BadPhrase}' ({issue.Reason})",
                "" => $"'{issue.BadPhrase}' ({issue.Reason}, gợi ý bỏ mảnh thừa)",
                _ => $"'{issue.BadPhrase}' -> gợi ý '{issue.SuggestedFix}' ({issue.Reason})"
            }));
    }

    /// <summary>
    /// (b) Khi đã retry vẫn còn lỗi chữ: sửa cục bộ nếu chắc chắn, hoặc xóa câu chứa lỗi không sửa được.
    /// </summary>
    public static string ApplyLocalTypoFixesOrRemoveBrokenSentences(
        string text,
        out int localFixCount,
        out int removedSentenceCount)
    {
        localFixCount = 0;
        removedSentenceCount = 0;
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var current = text;
        var initialIssues = InspectVietnameseText(current);

        // 1. Áp dụng các sửa lỗi chắc chắn (SuggestedFix != null)
        foreach (var issue in initialIssues.Where(x => x.SuggestedFix != null))
        {
            if (issue.SuggestedFix == string.Empty)
            {
                var updated = Regex.Replace(current, $@"(?<!\p{{L}}){Regex.Escape(issue.BadPhrase)}(?!\p{{L}})\s*", string.Empty, RegexOptions.IgnoreCase);
                if (!string.Equals(updated, current, StringComparison.Ordinal))
                {
                    current = Regex.Replace(updated, @"[ \t]{2,}", " ");
                    localFixCount++;
                }
            }
            else
            {
                var fixText = issue.SuggestedFix!;
                var updated = Regex.Replace(
                    current,
                    $@"(?<!\p{{L}}){Regex.Escape(issue.BadPhrase)}(?!\p{{L}})",
                    m => char.IsUpper(m.Value[0]) && fixText.Length > 0
                        ? char.ToUpper(fixText[0], CultureInfo.CurrentCulture) + fixText[1..]
                        : fixText,
                    RegexOptions.IgnoreCase);
                if (!string.Equals(updated, current, StringComparison.Ordinal))
                {
                    current = updated;
                    localFixCount++;
                }
            }
        }

        // 2. Nếu vẫn còn âm tiết bất thường không thể sửa chắc chắn -> xóa câu chứa lỗi
        var remaining = InspectVietnameseText(current);
        if (remaining.Count > 0)
        {
            var paragraphs = current.Split(new[] { "\r\n\r\n", "\n\n" }, StringSplitOptions.None);
            var keptParagraphs = new List<string>();

            foreach (var para in paragraphs)
            {
                var sentences = Regex.Split(para, @"(?<=[\.\!\?])\s+");
                var keptSentences = new List<string>();
                foreach (var sentence in sentences)
                {
                    if (string.IsNullOrWhiteSpace(sentence)) continue;
                    if (InspectVietnameseText(sentence).Count > 0)
                    {
                        removedSentenceCount++;
                        continue;
                    }
                    keptSentences.Add(sentence.Trim());
                }

                if (keptSentences.Count > 0)
                {
                    keptParagraphs.Add(string.Join(" ", keptSentences));
                }
            }

            current = string.Join("\n\n", keptParagraphs);
        }

        return current.Trim();
    }

    /// <summary>
    /// Guard tất định nhận diện văn bản tiếng Việt (không phụ thuộc trường language của LLM).
    /// </summary>
    public static bool IsPredominantlyVietnamese(string? text, out double viDiacriticRatio, out double pureViRatio)
    {
        viDiacriticRatio = 0.0;
        pureViRatio = 0.0;
        if (string.IsNullOrWhiteSpace(text)) return false;

        const string viSpecificChars = "àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉịĩòóỏọõôồốổộỗơờớởợỡùúủụũừứửữựỳýỷỵỹ";
        var tokens = text.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
        int total = 0, diacritics = 0, pureVi = 0;

        foreach (var raw in tokens)
        {
            if (raw == UncertainMarker) continue;
            var core = ExtractCoreToken(raw);
            if (string.IsNullOrEmpty(core) || !Regex.IsMatch(core, @"\p{L}")) continue;

            total++;
            var lower = core.ToLowerInvariant();
            if (lower.Any(ch => viSpecificChars.Contains(ch)))
            {
                diacritics++;
            }
            if (IsPureVietnameseSyllable(core))
            {
                pureVi++;
            }
        }

        if (total == 0) return false;
        viDiacriticRatio = diacritics / (double)total;
        pureViRatio = pureVi / (double)total;
        return viDiacriticRatio >= 0.08 || pureViRatio >= 0.65;
    }

    public static double ComputeDeterministicOovRatio(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return 0.0;
        var tokens = text.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
        int total = 0, oov = 0;
        foreach (var raw in tokens)
        {
            if (raw == UncertainMarker) continue;
            var core = ExtractCoreToken(raw);
            if (string.IsNullOrEmpty(core) || !Regex.IsMatch(core, @"\p{L}")) continue;
            total++;
            if (!IsValidVietnameseOrCommonToken(core))
            {
                oov++;
            }
        }
        return total > 0 ? oov / (double)total : 0.0;
    }

    private static string ExtractCoreToken(string rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return string.Empty;
        var match = PunctuationTrimRegex().Match(rawToken.Trim());
        return match.Success ? match.Groups["core"].Value : rawToken.Trim();
    }
}
