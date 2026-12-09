export type Role = 'ADMIN' | 'EDITOR' | 'AUTHOR' | 'READER';

/**
 * Danh mục quyền. Mỗi route admin của API khai báo đúng một quyền,
 * web chỉ dùng bảng này để ẩn/hiện menu, không thay cho kiểm tra ở API.
 */
export const PERMISSIONS = {
  'admin:access': 'Vào trang quản trị',
  'stories:create': 'Tạo truyện',
  'stories:edit-own': 'Sửa truyện và chương của mình',
  'stories:edit-any': 'Sửa mọi truyện và chương',
  'stories:publish': 'Đăng / ẩn truyện',
  'chapters:delete': 'Xóa chương',
  'stories:delete': 'Đưa truyện vào thùng rác, khôi phục, xóa vĩnh viễn',
  'stories:clone': 'Clone truyện từ URL',
  'ads:manage': 'Quản lý quảng cáo',
  'stats:view': 'Xem thống kê',
  'settings:manage': 'Cài đặt site (Analytics, mở khóa)',
  'users:manage': 'Quản lý người dùng và vai trò',
  'tokens:manage-own': 'Tạo / thu hồi token API của mình',
  'chapters:read': 'Đọc truyện, mở khóa chương',
} as const;

export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: ALL,
  EDITOR: [
    'admin:access',
    'stories:create',
    'stories:edit-own',
    'stories:edit-any',
    'stories:publish',
    'chapters:delete',
    'stories:delete',
    'stories:clone',
    'stats:view',
    'tokens:manage-own',
    'chapters:read',
  ],
  AUTHOR: ['admin:access', 'stories:create', 'stories:edit-own', 'stories:publish', 'tokens:manage-own', 'chapters:read'],
  READER: ['chapters:read'],
};

export const ROLE_INFO: Record<Role, { label: string; description: string }> = {
  ADMIN: { label: 'Quản trị viên', description: 'Toàn quyền: người dùng, quảng cáo, cài đặt và mọi nội dung.' },
  EDITOR: { label: 'Biên tập viên', description: 'Sửa, đăng, xóa chương mọi truyện, clone truyện. Không quản lý người dùng, quảng cáo.' },
  AUTHOR: { label: 'Tác giả', description: 'Viết và đăng truyện của chính mình. Không xóa chương, không sửa truyện người khác.' },
  READER: { label: 'Độc giả', description: 'Đọc truyện và mở khóa chương bằng quảng cáo.' },
};

export const ROLES = Object.keys(ROLE_PERMISSIONS) as Role[];

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return role ? ROLE_PERMISSIONS[role].includes(permission) : false;
}
