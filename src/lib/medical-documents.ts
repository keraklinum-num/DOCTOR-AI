import { supabase } from "@/lib/supabase";

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const maxSize = 10 * 1024 * 1024;

async function readError(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  const code = body && typeof body === "object" && "error" in body
    ? String(body.error)
    : "service_unavailable";
  return new Error(code);
}

export async function uploadMedicalDocument(file: File): Promise<string> {
  if (!supabase) throw new Error("storage_unavailable");
  if (!allowedTypes.has(file.type) || file.size < 1 || file.size > maxSize) {
    throw new Error("invalid_document");
  }

  const signedResponse = await fetch("/api/patient/documents/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    }),
  });
  if (!signedResponse.ok) throw await readError(signedResponse);
  const signed = await signedResponse.json() as { documentId: string; path: string; token: string };

  const { error: uploadError } = await supabase.storage
    .from("medical-documents")
    .uploadToSignedUrl(signed.path, signed.token, file, {
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const completeResponse = await fetch(`/api/patient/documents/${signed.documentId}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!completeResponse.ok) throw await readError(completeResponse);
  return signed.documentId;
}

export async function getMedicalDocumentUrl(documentId: string): Promise<string> {
  const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, { cache: "no-store" });
  if (!response.ok) throw await readError(response);
  const result = await response.json() as { url: string };
  return result.url;
}

export async function listMedicalDocuments(patientId?: string): Promise<Array<{
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: "pending" | "uploaded";
  created_at: string;
}>> {
  const query = patientId ? `?patientId=${encodeURIComponent(patientId)}` : "";
  const response = await fetch(`/api/documents${query}`, { cache: "no-store" });
  if (!response.ok) throw await readError(response);
  return response.json();
}
