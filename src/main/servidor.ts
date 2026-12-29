/** Endereço do servidor da Luneta (links e licenças). O antigo (workers.dev) continua no ar. */
export const SERVIDOR_LINKS = (process.env['LUNETA_SERVIDOR'] ?? 'https://lunetaapp.com').replace(/\/$/, '')
