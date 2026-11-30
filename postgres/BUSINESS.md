# Bản kế toán doanh nghiệp

Nhánh `feature/business-accounting` dùng cơ sở dữ liệu PostgreSQL riêng `finance_business` trên `127.0.0.1:5433`. Cơ sở dữ liệu tài chính cá nhân `finance_management` vẫn giữ nguyên. File `.env` cục bộ đang trỏ đến `finance_business`; cấu hình cũ đã được lưu ở `.env.personal.local` (cả hai đều bị Git bỏ qua). Khi đổi nhánh, hãy kiểm tra lại `.env` và khởi động lại Next.js.

Khởi tạo DB mới từ đầu: chạy `postgres/schema.sql`, sau đó `postgres/business.sql`. Tài khoản đăng nhập hiện tại đã được sao chép sang DB mới, không sao chép giao dịch hoặc số dư cá nhân. Đăng nhập lại vì phiên đăng nhập không được sao chép.

Các mục trong menu:

- **Chứng từ** (`/business/vouchers`): lập nháp, ghi sổ, xem định khoản.
- **Khách hàng & NCC** (`/business/partners`): khai báo đối tượng giao dịch.
- **Công nợ** (`/business/receivables`): số phải thu TK 131 và phải trả TK 331 theo đối tượng.
- **Hệ thống tài khoản** (`/business/accounts`): xem và bổ sung tài khoản kế toán.
- **Báo cáo phát sinh** (`/business/trial`): tổng hợp phát sinh Nợ/Có.
- **Khóa sổ** (`/business/periods`): quản lý kỳ kế toán tháng.
- **Doanh nghiệp** (`/business/profile`): thông tin pháp lý và năm tài chính.

Luồng sử dụng:

1. Khai báo thông tin doanh nghiệp; ứng dụng tạo một số tài khoản thông dụng để bắt đầu. Kiểm tra, bổ sung hệ thống tài khoản phù hợp với doanh nghiệp.
2. Tạo khách hàng hoặc nhà cung cấp nếu cần theo dõi công nợ.
3. Lập chứng từ với ít nhất hai dòng Nợ/Có, tổng Nợ bằng tổng Có; lưu nháp rồi ghi sổ. Chỉ khi ghi sổ mới tạo bút toán.
4. Xem phát sinh ở bảng cân đối và công nợ TK 131/331 theo đối tượng. Khóa kỳ sau khi xử lý hết chứng từ nháp.

Đây là nền tảng kế toán doanh nghiệp ở giai đoạn đầu, chưa có hóa đơn điện tử, quản lý tồn kho theo số lượng/giá vốn, lương, khấu hao tự động, kết chuyển cuối năm, số dư đầu kỳ, thuế GTGT tự động hoặc bộ báo cáo tài chính pháp định. Các khoản phải thu/phải trả chỉ được tính từ chứng từ có chọn đối tượng và dùng TK 131/331. Bảng cân đối đang trình bày **phát sinh lũy kế**, chưa trình bày số dư đầu/cuối kỳ. Cần kế toán phụ trách rà soát trước khi dùng dữ liệu để kê khai hoặc nộp báo cáo.
