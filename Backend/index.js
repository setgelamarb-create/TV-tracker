import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const app = express();
const { Pool } = pg;

app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

app.get("/api/shows", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM shows ORDER BY id DESC");
    res.json(result.rows);
  } catch (err) {
    console.error("GET /api/shows error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/shows", async (req, res) => {
  try {
    const { title, current_episode, total_episodes, status } = req.body;
    const cleanTitle = (title || "").trim();
    if (!cleanTitle) {
      return res.status(400).json({ error: "Цувралын нэр шаардлагатай" });
    }

    const ep = Math.max(0, Number(current_episode ?? 0) || 0);
    const total = Math.max(1, Number(total_episodes ?? 12) || 12);
    const nextStatus =
      ep >= total ? "completed" : status || "watching";

    const result = await pool.query(
      `INSERT INTO shows (title, current_episode, total_episodes, status)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [cleanTitle, Math.min(ep, total), total, nextStatus]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("POST /api/shows error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/shows/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existingRes = await pool.query("SELECT * FROM shows WHERE id = $1", [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: "Цуврал олдсонгүй" });
    }

    const current = existingRes.rows[0];
    const total = Math.max(1, Number(req.body.total_episodes ?? current.total_episodes) || 12);
    let ep = Math.max(0, Number(req.body.current_episode ?? current.current_episode) || 0);
    if (ep > total) ep = total;

    let status = req.body.status ?? current.status;
    if (ep >= total) {
      status = "completed";
    } else if (status === "completed" && ep < total) {
      status = "watching";
    }

    const updated = await pool.query(
      `UPDATE shows
       SET current_episode = $1, total_episodes = $2, status = $3
       WHERE id = $4
       RETURNING *`,
      [ep, total, status, id]
    );
    res.json(updated.rows[0]);
  } catch (err) {
    console.error("PATCH /api/shows/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/shows/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await pool.query(
      "DELETE FROM shows WHERE id = $1 RETURNING *",
      [id]
    );
    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: "Цуврал олдсонгүй" });
    }
    res.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/shows/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});