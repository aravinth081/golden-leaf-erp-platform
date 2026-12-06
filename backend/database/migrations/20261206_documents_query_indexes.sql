-- Supports the server-side filtering / ordering / pagination used by frontend/src/services/firestore.ts
-- Safe to run repeatedly. Run in the Supabase SQL editor.

-- Stable pagination + "latest first" listing per collection
CREATE INDEX IF NOT EXISTS idx_documents_col_active_updated
  ON public.documents (collection, is_deleted, updated_at DESC, id);

-- Common equality filters pushed down as data->>'field'
CREATE INDEX IF NOT EXISTS idx_documents_data_branch
  ON public.documents (collection, (data->>'branchId'));
CREATE INDEX IF NOT EXISTS idx_documents_data_employee
  ON public.documents (collection, (data->>'employeeId'));
CREATE INDEX IF NOT EXISTS idx_documents_data_status
  ON public.documents (collection, (data->>'status'));
CREATE INDEX IF NOT EXISTS idx_documents_data_date
  ON public.documents (collection, (data->>'date'));
