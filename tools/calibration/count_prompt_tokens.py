import json
import urllib.request
import re

cfg = json.load(open(r"c:\Users\PC\VibeScript.Api\appsettings.Development.json", encoding="utf-8"))
key = cfg["Gemini"]["ApiKey"]
sys_p = open(r"c:\Users\PC\VibeScript.Api\Prompts\RadioPodcast.system.txt", encoding="utf-8").read()
rs = open(r"c:\Users\PC\VibeScript.Api\Services\RadioScriptService.cs", encoding="utf-8").read()

idx = rs.find("public static string BuildForceThemePromptNote(\n        string? resolvedTheme")
if idx < 0:
    idx = rs.find("public static string BuildForceThemePromptNote(")
    idx = rs.find("public static string BuildForceThemePromptNote(", idx + 1)
end_idx = rs.find("private static List<string> TokenizeLowerWords", idx)
snippet = rs[idx:end_idx]

def count_tokens(text):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:countTokens?key={key}"
    req = urllib.request.Request(
        url,
        data=json.dumps({"contents": [{"parts": [{"text": text}]}]}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8")).get("totalTokens", 0)

t_sys = count_tokens(sys_p)
t_note = count_tokens(snippet)
t_total = count_tokens(sys_p + "\n" + snippet)
print(f"SYS_CHARS={len(sys_p)} SYS_TOKENS={t_sys}")
print(f"NOTE_CODE_CHARS={len(snippet)} NOTE_TOKENS~={t_note}")
print(f"COMBINED_TOKENS={t_total}")
