import fs from 'fs';
import path from 'path';

export type TenantHeaderSource = {
    name?: string | null;
    tradeName?: string | null;
    cnpj?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    logo_url?: string | null;
};

const MIME_BY_EXT: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
};

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const filled = (value?: string | null) => {
    const text = value?.trim();
    return text ? text : null;
};

function resolveLogoSrc(logoUrl?: string | null): string | null {
    const value = filled(logoUrl);
    if (!value) return null;

    if (value.startsWith('data:') || /^https?:\/\//i.test(value)) {
        return value;
    }

    const fileName = path.basename(value);
    const filePath = path.resolve(process.cwd(), 'uploads', 'logos', fileName);
    if (!fs.existsSync(filePath)) return null;

    try {
        const ext = path.extname(fileName).slice(1).toLowerCase();
        const mime = MIME_BY_EXT[ext] ?? 'image/png';
        const content = fs.readFileSync(filePath);
        return `data:${mime};base64,${content.toString('base64')}`;
    } catch {
        return null;
    }
}

export function buildTenantHeaderHtml(tenant: TenantHeaderSource): string {
    const displayName = filled(tenant.tradeName) || filled(tenant.name) || 'Assistência Técnica';
    const safeName = escapeHtml(displayName);
    const logoSrc = resolveLogoSrc(tenant.logo_url);
    const logo = logoSrc
        ? `<img src="${escapeHtml(logoSrc)}" alt="${safeName}" style="max-height: 60px; object-fit: contain;" />`
        : '';

    const infoLines = [
        filled(tenant.cnpj) ? `CNPJ: ${escapeHtml(filled(tenant.cnpj)!)}` : null,
        filled(tenant.phone) ? `Tel: ${escapeHtml(filled(tenant.phone)!)}` : null,
        filled(tenant.email) ? `E-mail: ${escapeHtml(filled(tenant.email)!)}` : null,
        filled(tenant.address) ? escapeHtml(filled(tenant.address)!) : null,
    ].filter((line): line is string => Boolean(line));

    const info = infoLines.length
        ? `<div class="header-info">${infoLines.join('<br />')}</div>`
        : '';

    return `<div class="header">
      <div class="header-brand">
        ${logo}
        <div class="header-title"><h2>${safeName}</h2></div>
      </div>
      ${info}
    </div>`;
}
