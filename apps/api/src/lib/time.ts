const VN_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Ngày theo giờ Việt Nam dạng YYYY-MM-DD, dùng làm khóa thống kê. */
export function vnDateKey(date: Date = new Date()): string {
  return VN_DATE.format(date);
}
