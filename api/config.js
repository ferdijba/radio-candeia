const { neon } = require('@neondatabase/serverless');

const DEFAULTS = {
  stream: '',
  yt: '',
  canal: '',
  locutor: 'Locutor a definir',
  programa: 'Programa da tarde',
  genero: 'Variado',
  foto: '',
  fotoOff: '',
  live: false,
  patrocinadores: [],
  radios: [],
  radio24: '',
  radioGrade: [],
  locutores: [],
  programacao: [],
  casterEmbed: '',
  playerTopo: true,
  playerCaster: true,
  exibirYoutube: true,
  autoPlay: true,
  vinhetas: [],
  feeds: [],
  estilos: ['Variado','Pop','MPB','Sertanejo','Forró','Rock','Samba','Pagode','Gospel','Eletrônica','Hip Hop','Jazz','Clássica','Country','Reggae','Funk'],
  noticias: [],
  exibirNoticias: true,
  exibirAnuncios: true,
  noticiasColunas: 4,
  noticiasQtd: 8,
  noticiasQtdCel: 4
};

const MAX_BYTES = 3 * 1024 * 1024;
let tabelaPronta = false;

async function getSql() {
  const sql = neon(process.env.DATABASE_URL);
  if (!tabelaPronta) {
    await sql`CREATE TABLE IF NOT EXISTS station_config (
      id INT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    tabelaPronta = true;
  }
  return sql;
}

function autorizado(req) {
  const senha = process.env.ADMIN_PASSWORD;
  return !!senha && req.headers['x-admin-password'] === senha;
}

function limpar(body) {
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    if (body[k] === undefined) continue;
    if (k === 'patrocinadores') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 12).map(p => ({
        nome: String((p && p.nome) || '').slice(0, 80),
        slogan: String((p && p.slogan) || '').slice(0, 120),
        logo: (p && typeof p.logo === 'string' && p.logo.startsWith('data:image/') && p.logo.length <= 150000) ? p.logo : ''
      }));
    } else if (k === 'locutores') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 40).map(l => ({
        nome: String((l && l.nome) || '').slice(0, 80),
        foto: (l && typeof l.foto === 'string' && l.foto.startsWith('data:image/') && l.foto.length <= 150000) ? l.foto : '',
        youtube: String((l && l.youtube) || '').slice(0, 200),
        instagram: String((l && l.instagram) || '').slice(0, 200),
        x: String((l && l.x) || '').slice(0, 200),
        facebook: String((l && l.facebook) || '').slice(0, 200),
        tiktok: String((l && l.tiktok) || '').slice(0, 200),
        padrao: !!(l && l.padrao)
      }));
    } else if (k === 'programacao') {
      const TIPOS = ['diaria', 'semanal', 'data'];
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 300).map(p => ({
        id: String((p && p.id) || '').slice(0, 40),
        tipo: TIPOS.includes(p && p.tipo) ? p.tipo : 'diaria',
        diaSemana: Math.min(6, Math.max(0, parseInt(p && p.diaSemana, 10) || 0)),
        data: /^\d{4}-\d{2}-\d{2}$/.test((p && p.data) || '') ? p.data : '',
        horario: /^\d{2}:\d{2}$/.test((p && p.horario) || '') ? p.horario : '00:00',
        programa: String((p && p.programa) || '').slice(0, 80),
        estilo: String((p && p.estilo) || '').slice(0, 40),
        locutor: String((p && p.locutor) || '').slice(0, 80),
        quadro: String((p && p.quadro) || '').slice(0, 40),
        dias: [...new Set((Array.isArray(p && p.dias) ? p.dias : []).map(d => parseInt(d, 10)).filter(d => d >= 0 && d <= 6))].sort(),
        fim: /^\d{2}:\d{2}$/.test((p && p.fim) || '') ? p.fim : '',
        mostrar: (p && p.mostrar) === 'logo' ? 'logo' : 'locutor',
        logo: (p && typeof p.logo === 'string' && p.logo.startsWith('data:image/') && p.logo.length <= 150000) ? p.logo : ''
      }));
    } else if (k === 'vinhetas') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 20).map(s => String(s || '').slice(0, 140)).filter(Boolean);
    } else if (k === 'estilos') {
      const lista = (Array.isArray(body[k]) ? body[k] : []).map(e => String(e || '').trim().slice(0, 40)).filter(Boolean);
      out[k] = [...new Set(lista)].slice(0, 60);
    } else if (k === 'feeds') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 20).map(u => String(u || '').trim().slice(0, 300)).filter(u => /^https?:\/\//.test(u));
    } else if (k === 'noticias') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 50).map(n => ({
        titulo: String((n && n.titulo) || '').slice(0, 160),
        resumo: String((n && n.resumo) || '').slice(0, 300),
        link: String((n && n.link) || '').slice(0, 500),
        fonte: String((n && n.fonte) || '').slice(0, 80),
        categoria: String((n && n.categoria) || '').slice(0, 40),
        quando: String((n && n.quando) || '').slice(0, 40)
      })).filter(n => n.titulo);
    } else if (k === 'casterEmbed') {
      out[k] = String(body[k] || '').slice(0, 3000);
    } else if (k === 'fotoOff') {
      out[k] = (typeof body[k] === 'string' && body[k].startsWith('data:image/')) ? body[k] : '';
    } else if (k === 'radios') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 30).map(r => ({
        nome: String((r && r.nome) || '').slice(0, 80),
        url: String((r && r.url) || '').slice(0, 500)
      }));
    } else if (k === 'radioGrade') {
      out[k] = (Array.isArray(body[k]) ? body[k] : []).slice(0, 60).map(g => ({
        nome: String((g && g.nome) || '').slice(0, 80),
        url: String((g && g.url) || '').slice(0, 500),
        dias: Array.isArray(g && g.dias) ? [...new Set(g.dias.map(Number).filter(n => n >= 0 && n <= 6))].sort() : [0, 1, 2, 3, 4, 5, 6],
        inicio: /^\d{2}:\d{2}$/.test(g && g.inicio) ? g.inicio : '00:00',
        fim: /^\d{2}:\d{2}$/.test(g && g.fim) ? g.fim : '23:59'
      }));
    } else if (typeof DEFAULTS[k] === 'number') {
      out[k] = Math.min(20, Math.max(1, parseInt(body[k], 10) || DEFAULTS[k]));
    } else if (typeof DEFAULTS[k] === 'boolean') {
      out[k] = !!body[k];
    } else {
      out[k] = String(body[k]);
    }
  }
  return out;
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const sql = await getSql();
      const rows = await sql`SELECT data FROM station_config WHERE id = 1`;
      const data = rows.length ? { ...DEFAULTS, ...rows[0].data } : DEFAULTS;
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      if (!autorizado(req)) return res.status(401).json({ error: 'Senha incorreta' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const data = limpar(body);
      if (Buffer.byteLength(JSON.stringify(data), 'utf8') > MAX_BYTES) {
        return res.status(413).json({ error: 'Foto muito grande. Use uma imagem menor.' });
      }
      const sql = await getSql();
      await sql`INSERT INTO station_config (id, data, updated_at)
        VALUES (1, ${JSON.stringify(data)}::jsonb, now())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erro no servidor. Verifique a conexão com o banco.' });
  }
};
