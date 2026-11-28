// src/main/services/conversationsService.js
const { ID } = require("../utils/helpers");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function requireCanEdit() {
  return;
}

function requireProject(projectService) {
  const cur = projectService?.getCurrentProject?.();
  if (!cur?.db || !cur?.projectPath) throw new Error("No project open");
  return cur;
}

function safeJsonStringify(v) {
  try { return JSON.stringify(v ?? null); } catch { return "null"; }
}

function safeJsonParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}

function rowToConversation(row) {
  if (!row) return null;
  return {
    ...row,
    messages: safeJsonParse(row.messages) ?? [],
    data: safeJsonParse(row.data) ?? {},
  };
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

function getAllConversations(projectService, params = {}) {
  const { db } = requireProject(projectService);
  const includeDeleted = !!params?.includeDeleted;

  const sql = includeDeleted
    ? `SELECT * FROM conversations ORDER BY updated_at DESC`
    : `SELECT * FROM conversations WHERE deleted_at IS NULL ORDER BY updated_at DESC`;

  const rows = db.prepare(sql).all();
  return rows.map(rowToConversation);
}

function getConversation(projectService, id) {
  const { db } = requireProject(projectService);
  const row = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id);
  return rowToConversation(row);
}

function createConversation(projectService, data = {}) {
  requireCanEdit();
  const { db } = requireProject(projectService);

  const now = Date.now();
  const id = data.id || ID();

  const row = {
    id,
    title: data.title ?? "New Conversation",
    type: data.type ?? null,
    model_id: data.model_id ?? null,
    messages: safeJsonStringify(data.messages ?? []),
    data: safeJsonStringify(data.data ?? {}),
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  db.prepare(`
    INSERT INTO conversations (id, title, type, model_id, messages, data, created_at, updated_at, deleted_at)
    VALUES (@id, @title, @type, @model_id, @messages, @data, @created_at, @updated_at, @deleted_at)
  `).run(row);

  return rowToConversation(db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id));
}

function updateConversation(projectService, id, patch = {}) {
  requireCanEdit();
  const { db } = requireProject(projectService);

  const existing = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id);
  if (!existing) throw new Error(`Conversation not found: ${id}`);

  const now = Date.now();

  const next = {
    id,
    title:    "title"    in patch ? patch.title    : existing.title,
    type:     "type"     in patch ? patch.type     : existing.type,
    model_id: "model_id" in patch ? patch.model_id : existing.model_id,
    messages: "messages" in patch ? safeJsonStringify(patch.messages) : existing.messages,
    data:     "data"     in patch ? safeJsonStringify(patch.data)     : existing.data,
    updated_at: now,
  };

  db.prepare(`
    UPDATE conversations
    SET title = @title, type = @type, model_id = @model_id, messages = @messages, data = @data, updated_at = @updated_at
    WHERE id = @id
  `).run(next);

  return rowToConversation(db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id));
}

function deleteConversation(projectService, id) {
  requireCanEdit();
  const { db } = requireProject(projectService);
  const now = Date.now();
  db.prepare(`UPDATE conversations SET deleted_at = ? WHERE id = ?`).run(now, id);
  return { ok: true };
}

function restoreConversation(projectService, id) {
  requireCanEdit();
  const { db } = requireProject(projectService);
  db.prepare(`UPDATE conversations SET deleted_at = NULL WHERE id = ?`).run(id);
  return { ok: true };
}

function hardDeleteConversation(projectService, id) {
  requireCanEdit();
  const { db } = requireProject(projectService);
  db.prepare(`DELETE FROM conversations WHERE id = ?`).run(id);
  return { ok: true };
}

module.exports = {
  getAllConversations,
  getConversation,
  createConversation,
  updateConversation,
  deleteConversation,
  restoreConversation,
  hardDeleteConversation,
};
