import Link from 'next/link';
import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react';

export default async function TermsPage({
    params,
}: {
    params: Promise<{ locale?: string }>;
}) {
    const { locale = 'vi' } = (await params) || {};

    return (
        <div className="min-h-full max-w-4xl mx-auto px-6 py-10 space-y-8">
            <Link
                href={`/${locale}/login`}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition"
            >
                <ArrowLeft className="size-3.5" />
                <span>Quay lại Đăng nhập</span>
            </Link>

            <div className="space-y-2 border-b border-border pb-6">
                <div className="flex items-center gap-2 text-primary">
                    <FileText className="size-5" />
                    <span className="font-mono text-xs uppercase tracking-wider font-semibold">Pháp lý</span>
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground font-mono">
                    Điều khoản dịch vụ (Terms of Service)
                </h1>
                <p className="text-xs text-muted-foreground">
                    Cập nhật lần cuối: Ngày 30 tháng 10 năm 2026
                </p>
            </div>

            <div className="space-y-6 text-sm text-foreground/80 leading-7">
                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">1. Giới thiệu và Phạm vi áp dụng</h2>
                    <p>
                        Chào mừng bạn đến với FARNESE.AI (&quot;chúng tôi&quot;, &quot;nền tảng&quot;). Bằng việc truy cập hoặc sử dụng các công cụ tạo kịch bản, chuyển đổi giọng đọc (Voice-Over), hòa trộn âm thanh và các dịch vụ AI liên quan, bạn đồng ý tuân thủ toàn bộ các điều khoản và điều kiện được nêu tại đây.
                    </p>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">2. Tài khoản và Bảo mật phiên</h2>
                    <p>
                        Người dùng có trách nhiệm bảo mật thông tin đăng nhập và phiên làm việc của mình. Hệ thống áp dụng cơ chế tự động giới hạn thời gian phiên (60 phút) và giới hạn số lần đăng nhập trong ngày để ngăn chặn các truy cập trái phép. Mọi hoạt động phát sinh từ tài khoản của bạn thuộc trách nhiệm của bạn.
                    </p>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">3. Quyền sở hữu trí tuệ và Nội dung sáng tạo</h2>
                    <p>
                        Bạn giữ quyền sở hữu đối với các kịch bản, lời nhạc và tài nguyên do bạn cung cấp hoặc tạo ra thông qua FARNESE.AI. Bạn cam kết không sử dụng nền tảng để tạo nội dung vi phạm bản quyền, phỉ báng, xuyên tạc hoặc vi phạm quy định pháp luật.
                    </p>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">4. Giới hạn dịch vụ và Thay đổi điều khoản</h2>
                    <p>
                        Chúng tôi có quyền điều chỉnh, nâng cấp hoặc tạm ngừng cung cấp dịch vụ để bảo trì định kỳ. Các thay đổi trong điều khoản sẽ có hiệu lực ngay khi được công bố trên trang web này.
                    </p>
                </section>
            </div>
        </div>
    );
}

