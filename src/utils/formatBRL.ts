export function formatBRL(value: number | string | unknown): string {
    const num = Number(value || 0);
    return 'R$ ' + num.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
