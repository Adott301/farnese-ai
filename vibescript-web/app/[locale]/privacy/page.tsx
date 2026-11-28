import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Lock } from 'lucide-react';

export default async function PrivacyPage({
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
                    <ShieldCheck className="size-5" />
                    <span className="font-mono text-xs uppercase tracking-wider font-semibold">Quyền riêng tư</span>
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-foreground font-mono">
                    Chính sách bảo mật (Privacy Policy)
                </h1>
                <p className="text-xs text-muted-foreground">
                    Cập nhật lần cuối: Ngày 30 tháng 10 năm 2026
                </p>
            </div>

            <div className="space-y-6 text-sm text-foreground/80 leading-7">
                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">1. Thu thập thông tin người dùng</h2>
                    <p>
                        Chúng tôi chỉ thu thập các thông tin thiết yếu khi bạn đăng ký hoặc sử dụng dịch vụ, bao gồm: địa chỉ email, họ và tên, ảnh đại diện Google (nếu sử dụng Google OAuth), và nhật ký thời gian đăng nhập nhằm đảm bảo an toàn tài khoản.
                    </p>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">2. Mục đích sử dụng dữ liệu</h2>
                    <p>
                        Thông tin của bạn được sử dụng để:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                        <li>Cung cấp và duy trì phiên làm việc được xác thực bảo mật qua JWT.</li>
                        <li>Lưu trữ danh sách dự án gần đây (Recent Projects) đồng bộ theo từng tài khoản riêng biệt.</li>
                        <li>Xử lý tác vụ tạo kịch bản, âm thanh và kết xuất timeline podcast.</li>
                        <li>Phát hiện và ngăn chặn các hành vi spam hoặc xâm nhập trái phép.</li>
                    </ul>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">3. Cam kết bảo mật dữ liệu</h2>
                    <p>
                        Mật khẩu được mã hóa an toàn một chiều bằng thuật toán BCrypt trước khi lưu trữ vào hệ thống cơ sở dữ liệu. Chúng tôi cam kết không bán, chia sẻ hoặc tiết lộ thông tin cá nhân của bạn cho bất kỳ bên thứ ba nào vì mục đích thương mại.
                    </p>
                </section>

                <section className="space-y-2">
                    <h2 className="text-base font-semibold text-foreground">4. Quyền của người dùng</h2>
                    <p>
                        Bạn có quyền xem, chỉnh sửa thông tin cá nhân hoặc yêu cầu xóa toàn bộ các dự án đã tạo khỏi cơ sở dữ liệu bất kỳ lúc nào thông qua giao diện quản lý Thư viện kịch bản.
                    </p>
                </section>
            </div>
        </div>
    );
}

