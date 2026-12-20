const express = require('express');
const db = require('./db');
const app = express();
const port = 3000;
app.use(express.json());
function validateTitle(title) {
    if (typeof title !== 'string') return false;
    const t = title.trim();
    return t.length >= 1 && t.length <= 200;
}
// GET /api/health
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// GET /api/tasks
app.get('/api/tasks', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    if (!['all', 'active', 'completed'].includes(status)) {
        return res.status(400).json({ error: 'Некорректный статус' });
    }
    const page = req.query.page !== undefined ? Number(req.query.page) : 1;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 10;
    if (!Number.isInteger(page) || page < 1) {
        return res.status(400).json({ error: 'Некорректная страница' });
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        return res.status(400).json({ error: 'Некорректный лимит' });
    }
    let where = 'WHERE 1=1';
    const params = [];
    if (q !== '') {
        where += ' AND lower_ru(title) LIKE lower_ru(?)';
        params.push(`%${q}%`);
    }
    if (status === 'active') where += ' AND completed = 0';
    if (status === 'completed') where += ' AND completed = 1';
    const total = db.prepare(`SELECT COUNT(*) AS c FROM tasks ${where}`).get(...params).c;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const offset = (page - 1) * limit;
    const rows = db.prepare(
        `SELECT id, title, completed, created_at FROM tasks ${where}
         ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
    ).all(...params, limit, offset);
    res.json({
        items: rows.map(r => ({ ...r, completed: !!r.completed })),
        page,
        limit,
        total,
        total_pages: totalPages
    });
});
// POST /api/tasks
app.post('/api/tasks', (req, res) => {
    const { title } = req.body;
    if (!validateTitle(title)) {
        return res.status(400).json({ error: 'Название задачи' });
    }
    const info = db.prepare('INSERT INTO tasks (title) VALUES (?)').run(title.trim());
    const row = db.prepare('SELECT id, title, completed, created_at FROM tasks WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ ...row, completed: !!row.completed });
});
// PATCH /api/tasks/:id
app.patch('/api/tasks/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!existing) {
        return res.status(404).json({ error: 'Задача не найдена' });
    }
    const updates = [];
    const params = [];
    if (req.body.title !== undefined) {
        if (!validateTitle(req.body.title)) {
            return res.status(400).json({ error: 'Название задачи' });
        }
        updates.push('title = ?');
        params.push(req.body.title.trim());
    }
    if (req.body.completed !== undefined) {
        if (typeof req.body.completed !== 'boolean') {
            return res.status(400).json({ error: 'completed должно быть логическим значением' });
        }
        updates.push('completed = ?');
        params.push(req.body.completed ? 1 : 0);
    }
    if (updates.length === 0) {
        return res.status(400).json({ error: 'Нет полей для обновления' });
    }
    params.push(id);
    db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const row = db.prepare('SELECT id, title, completed, created_at FROM tasks WHERE id = ?').get(id);
    res.json({ ...row, completed: !!row.completed });
});
// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    if (info.changes === 0) {
        return res.status(404).json({ error: 'Задача не найдена' });
    }
    res.status(204).end();
});
app.listen(port, '127.0.0.1', () => {
    console.log(`Task DB server launched on http://127.0.0.1:${port}`);
});
