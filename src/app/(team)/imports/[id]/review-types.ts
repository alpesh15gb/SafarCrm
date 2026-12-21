export type ImportRow = {
  id: string; status: string; channel: string; file_name: string; mime: string; pages: number | null;
  error_code: string | null; error_summary: string | null; draft: unknown; draft_version: number; extraction: unknown;
  provider: string | null; parser_version: string | null; schema_version: string | null; attempts: number;
  result: { case_id: string; max_id: string; booking_line_id: string } | null; reject_reason: string | null; created_at: string;
  case_id: string | null; customer_id: string | null; booking_line_id: string | null;
  case: { id: string; max_id: string; title: string; customer_id: string } | null;
  customer: { id: string; full_name: string; mobile: string; customer_type: string } | null;
};

export type Picked = { id: string; label: string; sub?: string };
export type Match = { kind: "existing"; id: string; label: string } | { kind: "new"; first_name: string; last_name: string; mobile: string; title: string; gender: string } | null;
