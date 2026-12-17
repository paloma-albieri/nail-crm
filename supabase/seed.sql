-- Local/dev seed. Synthetic data only — never real client data (BR-112).
insert into public.legal_documents (kind, locale, version, content_path) values
  ('terms',   'pt-BR', '2026-12-17', '/pt-BR/terms'),
  ('privacy', 'pt-BR', '2026-12-17', '/pt-BR/privacy'),
  ('terms',   'ja-JP', '2026-12-17', '/ja-JP/terms'),
  ('privacy', 'ja-JP', '2026-12-17', '/ja-JP/privacy')
on conflict do nothing;
