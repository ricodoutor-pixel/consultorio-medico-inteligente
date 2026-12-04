interface BlogSchemaError {
  code?: string;
  message?: string;
}

export function isBlogGovernanceSchemaMissing(error: BlogSchemaError | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;

  return /(?:reviewer_name|reviewer_crm|reviewed_at|sources).*(?:does not exist|not found|could not find|schema cache)/i.test(
    error.message ?? "",
  );
}
