export const ADMIN_ROLES: string[] = ['ADMIN', 'SUPER_ADMIN'];

export function hasAdminAccess(role?: string | null): boolean {
    return !!role && ADMIN_ROLES.includes(role);
}
