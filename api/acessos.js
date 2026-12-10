const { neon } = require('@neondatabase/serverless');

let tabelasProntas = false;

function autorizado(req) {
  const senha = process.env.ADMIN_PASSWORD;
  return !!senha && req.headers['x-admin-password'] === senha;
}

async function getSql() {
  const sql = neon(process.env.DATABASE_URL);
  if (!tabelasProntas) {
    await sql`CREATE TABLE IF NOT EXISTS acessos_dia (
      dia DATE PRIMARY KEY,
      visitas INT NOT NULL DEFAULT 0,
      unicos INT NOT NULL DEFAULT 0
    )`;
    await sql`CREATE TABLE IF NOT EXISTS visitantes_dia (
      dia DATE NOT NULL,
      sid TEXT NOT NULL,
      PRIMARY KEY (dia, sid)
    )`;
    tabelasProntas = true;
  }
  return sql;
}

module.exports = async (req, res) => {
  try {
    const sql = await getSql();

    // Registra um acesso à página (cada carregamento conta como um acesso)
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const sid = String(body.sid || '');
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(sid)) return res.status(400).json({ error: 'sid inválido' });

      await sql`INSERT INTO acessos_dia (dia, visitas, unicos)
        VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, 1, 0)
        ON CONFLICT (dia) DO UPDATE SET visitas = acessos_dia.visitas + 1`;
      const novo = await sql`INSERT INTO visitantes_dia (dia, sid)
        VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, ${sid})
        ON CONFLICT (dia, sid) DO NOTHING
        RETURNING sid`;
      if (novo.length) {
        await sql`UPDATE acessos_dia SET unicos = unicos + 1
          WHERE dia = (now() AT TIME ZONE 'America/Sao_Paulo')::date`;
      }
      return res.status(200).json({ ok: true });
    }

    // Painel do admin: totais e últimos 14 dias
    if (req.method === 'GET') {
      if (!autorizado(req)) return res.status(401).json({ error: 'Senha incorreta' });
      const totais = await sql`SELECT COALESCE(SUM(visitas), 0)::int AS visitas,
        COALESCE(SUM(unicos), 0)::int AS unicos FROM acessos_dia`;
      const hoje = await sql`SELECT COALESCE(visitas, 0)::int AS visitas, COALESCE(unicos, 0)::int AS unicos
        FROM acessos_dia WHERE dia = (now() AT TIME ZONE 'America/Sao_Paulo')::date`;
      const dias = await sql`SELECT to_char(dia, 'DD/MM/YYYY') AS dia, visitas, unicos
        FROM acessos_dia ORDER BY dia DESC LIMIT 14`;
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        total: totais[0],
        hoje: hoje[0] || { visitas: 0, unicos: 0 },
        dias
      });
    }

    return res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erro no servidor' });
  }
};
