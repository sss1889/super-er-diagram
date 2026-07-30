// Fictional AI-product schema for blog screenshots (no real tables).
(function () {
  const DOMAINS = [
    { id: "iam",      jp: "組織・ユーザー", short: "IAM", color: "#5a5a5a", neutral: true },
    { id: "document", jp: "ドキュメント",   short: "DOC", color: "#c98a3a" },
    { id: "chat",     jp: "チャット",       short: "CHT", color: "#3a6fb0" },
    { id: "agent",    jp: "エージェント",   short: "AGT", color: "#5a4fc0" },
    { id: "billing",  jp: "課金",           short: "BIL", color: "#a83f8a" },
  ];

  const T = [];
  function table(t) { t.rows = t.rows ?? 0; T.push(t); }

  // ---------- iam ----------
  table({ id: "organizations", jp: "組織", domain: "iam", role: "hub",
    desc: "テナントの単位。ほぼすべてのテーブルの親。",
    columns: [
      { name: "id",         type: "bigint", pk: true },
      { name: "name",       type: "varchar(120)" },
      { name: "created_at", type: "timestamptz" },
    ], rows: 120 });

  table({ id: "users", jp: "ユーザー", domain: "iam", role: "hub",
    desc: "ログインユーザー。複数組織に所属できる。",
    columns: [
      { name: "id",           type: "bigint", pk: true },
      { name: "email",        type: "varchar(255)" },
      { name: "display_name", type: "varchar(80)" },
      { name: "created_at",   type: "timestamptz" },
    ], rows: 1800 });

  table({ id: "memberships", jp: "所属", domain: "iam", role: "join",
    desc: "組織とユーザーの多対多。ロールを持つ。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "user_id",         type: "bigint", fk: "users" },
      { name: "role",            type: "varchar(16)" },
    ], rows: 2100 });

  table({ id: "api_keys", jp: "APIキー", domain: "iam", role: "child",
    desc: "組織単位のAPIキー。利用ログの参照元。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "name",            type: "varchar(80)" },
      { name: "token_hash",      type: "varchar(64)" },
      { name: "created_at",      type: "timestamptz" },
    ], rows: 340 });

  // ---------- document ----------
  table({ id: "projects", jp: "プロジェクト", domain: "document", role: "hub",
    desc: "ドキュメント・チャット・エージェントの器。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "name",            type: "varchar(120)" },
      { name: "status",          type: "varchar(16)" },
      { name: "created_at",      type: "timestamptz" },
    ], rows: 560 });

  table({ id: "documents", jp: "ドキュメント", domain: "document", role: "hub",
    desc: "プロジェクトに取り込まれた文書。チャンクの親。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "project_id",      type: "bigint", fk: "projects" },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "title",           type: "text" },
      { name: "source_url",      type: "text" },
      { name: "status",          type: "varchar(16)" },
      { name: "created_at",      type: "timestamptz" },
      { name: "updated_at",      type: "timestamptz" },
    ], rows: 48000 });

  table({ id: "document_chunks", jp: "チャンク", domain: "document", role: "child",
    desc: "検索単位に分割した文書片。埋め込みの親。",
    columns: [
      { name: "id",          type: "bigint", pk: true },
      { name: "document_id", type: "bigint", fk: "documents" },
      { name: "position",    type: "int" },
      { name: "content",     type: "text" },
      { name: "token_count", type: "int" },
    ], rows: 2400000 });

  table({ id: "embeddings", jp: "埋め込み", domain: "document", role: "child",
    desc: "チャンクのベクトル表現。モデルごとに1行。",
    columns: [
      { name: "id",       type: "bigint", pk: true },
      { name: "chunk_id", type: "bigint", fk: "document_chunks" },
      { name: "model",    type: "varchar(64)" },
      { name: "vector",   type: "vector(1536)" },
    ], rows: 2400000 });

  table({ id: "tags", jp: "タグ", domain: "document", role: "master",
    desc: "組織ごとのドキュメント分類タグ。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "name",            type: "varchar(40)" },
    ], rows: 900 });

  table({ id: "document_tags", jp: "タグ紐付", domain: "document", role: "join",
    desc: "ドキュメントとタグの多対多。",
    columns: [
      { name: "id",          type: "bigint", pk: true },
      { name: "document_id", type: "bigint", fk: "documents" },
      { name: "tag_id",      type: "bigint", fk: "tags" },
    ], rows: 61000 });

  // ---------- chat ----------
  table({ id: "chat_sessions", jp: "チャットセッション", domain: "chat", role: "hub",
    desc: "ユーザーとの対話1本。メッセージの親。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "project_id",      type: "bigint", fk: "projects" },
      { name: "user_id",         type: "bigint", fk: "users" },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "title",           type: "varchar(200)" },
      { name: "created_at",      type: "timestamptz" },
    ], rows: 210000 });

  table({ id: "messages", jp: "メッセージ", domain: "chat", role: "tx",
    desc: "対話の1発言。user / assistant の両方を持つ。",
    columns: [
      { name: "id",          type: "bigint", pk: true },
      { name: "session_id",  type: "bigint", fk: "chat_sessions" },
      { name: "role",        type: "varchar(12)" },
      { name: "content",     type: "text" },
      { name: "model",       type: "varchar(64)" },
      { name: "token_count", type: "int" },
      { name: "created_at",  type: "timestamptz" },
    ], rows: 3800000 });

  table({ id: "message_citations", jp: "引用", domain: "chat", role: "child",
    desc: "回答が参照したチャンクの記録。",
    columns: [
      { name: "id",         type: "bigint", pk: true },
      { name: "message_id", type: "bigint", fk: "messages" },
      { name: "chunk_id",   type: "bigint", fk: "document_chunks" },
    ], rows: 5200000 });

  table({ id: "message_feedbacks", jp: "フィードバック", domain: "chat", role: "child",
    desc: "回答への評価。学習データの候補。",
    columns: [
      { name: "id",         type: "bigint", pk: true },
      { name: "message_id", type: "bigint", fk: "messages" },
      { name: "user_id",    type: "bigint", fk: "users" },
      { name: "rating",     type: "smallint" },
      { name: "comment",    type: "text" },
    ], rows: 42000 });

  // ---------- agent ----------
  table({ id: "agents", jp: "エージェント", domain: "agent", role: "hub",
    desc: "プロジェクト内に定義したエージェント。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "project_id",      type: "bigint", fk: "projects" },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "name",            type: "varchar(80)" },
      { name: "system_prompt",   type: "text" },
      { name: "model",           type: "varchar(64)" },
    ], rows: 780 });

  table({ id: "agent_runs", jp: "実行", domain: "agent", role: "tx",
    desc: "エージェントの1実行。ツール呼び出しの親。",
    columns: [
      { name: "id",          type: "bigint", pk: true },
      { name: "agent_id",    type: "bigint", fk: "agents" },
      { name: "session_id",  type: "bigint", fk: "chat_sessions" },
      { name: "status",      type: "varchar(16)" },
      { name: "started_at",  type: "timestamptz" },
      { name: "finished_at", type: "timestamptz" },
    ], rows: 96000 });

  table({ id: "tool_calls", jp: "ツール呼び出し", domain: "agent", role: "log",
    desc: "実行中のツール呼び出し履歴。",
    columns: [
      { name: "id",         type: "bigint", pk: true },
      { name: "run_id",     type: "bigint", fk: "agent_runs" },
      { name: "tool_name",  type: "varchar(80)" },
      { name: "arguments",  type: "jsonb" },
      { name: "result",     type: "jsonb" },
      { name: "created_at", type: "timestamptz" },
    ], rows: 410000 });

  table({ id: "tools", jp: "ツール定義", domain: "agent", role: "master",
    desc: "エージェントが使えるツールのカタログ。",
    columns: [
      { name: "id",          type: "bigint", pk: true },
      { name: "name",        type: "varchar(80)" },
      { name: "description", type: "text" },
      { name: "input_schema", type: "jsonb" },
    ], rows: 45 });

  table({ id: "agent_tools", jp: "ツール紐付", domain: "agent", role: "join",
    desc: "エージェントとツールの多対多。",
    columns: [
      { name: "id",       type: "bigint", pk: true },
      { name: "agent_id", type: "bigint", fk: "agents" },
      { name: "tool_id",  type: "bigint", fk: "tools" },
    ], rows: 2600 });

  // ---------- billing ----------
  table({ id: "plans", jp: "プラン", domain: "billing", role: "master",
    desc: "料金プランのマスタ。",
    columns: [
      { name: "id",            type: "bigint", pk: true },
      { name: "name",          type: "varchar(40)" },
      { name: "monthly_price", type: "int" },
      { name: "token_limit",   type: "bigint" },
    ], rows: 4 });

  table({ id: "subscriptions", jp: "契約", domain: "billing", role: "tx",
    desc: "組織とプランの契約状態。",
    columns: [
      { name: "id",                 type: "bigint", pk: true },
      { name: "organization_id",    type: "bigint", fk: "organizations" },
      { name: "plan_id",            type: "bigint", fk: "plans" },
      { name: "status",             type: "varchar(16)" },
      { name: "current_period_end", type: "date" },
    ], rows: 120 });

  table({ id: "invoices", jp: "請求", domain: "billing", role: "tx",
    desc: "契約から発行される月次請求。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "subscription_id", type: "bigint", fk: "subscriptions" },
      { name: "amount",          type: "int" },
      { name: "status",          type: "varchar(16)" },
      { name: "issued_at",       type: "date" },
    ], rows: 1400 });

  table({ id: "usage_logs", jp: "利用ログ", domain: "billing", role: "log",
    desc: "APIキー単位のトークン消費記録。",
    columns: [
      { name: "id",              type: "bigint", pk: true },
      { name: "organization_id", type: "bigint", fk: "organizations" },
      { name: "api_key_id",      type: "bigint", fk: "api_keys" },
      { name: "tokens_in",       type: "int" },
      { name: "tokens_out",      type: "int" },
      { name: "created_at",      type: "timestamptz" },
    ], rows: 8900000 });

  // ---- Boilerplate below: usually no need to edit. ----
  const RELATIONS = [];
  for (const t of T) {
    for (const c of t.columns) {
      if (c.fk && c.fk !== t.id) RELATIONS.push({ from: t.id, to: c.fk, column: c.name });
    }
  }
  const TABLES_BY_ID = Object.fromEntries(T.map(t => [t.id, t]));
  const DOMAIN_BY_ID = Object.fromEntries(DOMAINS.map(d => [d.id, d]));
  for (const t of T) { t.outbound = 0; t.inbound = 0; }
  for (const r of RELATIONS) {
    TABLES_BY_ID[r.from].outbound++;
    if (TABLES_BY_ID[r.to]) TABLES_BY_ID[r.to].inbound++;
  }
  for (const t of T) { t.degree = (t.outbound || 0) + (t.inbound || 0); }
  window.SCHEMA = { DOMAINS, TABLES: T, TABLES_BY_ID, DOMAIN_BY_ID, RELATIONS };
  console.log(`schema loaded: ${T.length} tables, ${RELATIONS.length} relations`);
})();
