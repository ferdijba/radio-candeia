module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const senha = process.env.ADMIN_PASSWORD;
  if (!senha) return res.status(500).json({ error: 'ADMIN_PASSWORD não configurada no Vercel' });
  if (body.senha === senha) return res.status(200).json({ ok: true });
  return res.status(401).json({ error: 'Senha incorreta' });
};
