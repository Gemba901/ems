import { apiClient } from "@/lib/api-client";
const API_URL = "/api";

function authHeaders(token: string) {
    return { Authorization: `Bearer ${token}` };
}

async function handleResponse<T>(res: Response): Promise<T> {
    if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.message || `Request failed with status ${res.status}`);
    }
    return res.json();
}

/** Give up when an upload makes no progress for this long. */
export const UPLOAD_STALL_MS = 30_000;
export const UPLOAD_TIMEOUT_MESSAGE =
    "The upload timed out. Check your connection and try again.";
export const UPLOAD_NETWORK_MESSAGE =
    "The upload could not reach the file server. Check your connection and try again.";

type XhrLike = Pick<XMLHttpRequest,
    "open" | "setRequestHeader" | "send" | "abort" | "status" | "upload"
    | "onload" | "onerror" | "onreadystatechange">;

/**
 * PUTs a file to its presigned URL and resolves with the HTTP status.
 *
 * Files go straight from the browser to the storage server, not through
 * Vercel. If a network blocks that server, fetch would hang with no error,
 * so this uses XMLHttpRequest and gives up when nothing has happened for
 * `stallMs`. Every progress event restarts the clock, so a large file on a
 * slow but working connection is not cut off.
 */
export function putFile(
    url: string,
    body: Blob,
    headers: Record<string, string>,
    stallMs: number = UPLOAD_STALL_MS,
    createXhr: () => XhrLike = () => new XMLHttpRequest(),
): Promise<number> {
    return new Promise((resolve, reject) => {
        const xhr = createXhr();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let settled = false;
        const finish = (outcome: () => void) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            outcome();
        };
        const restartClock = () => {
            clearTimeout(timer);
            timer = setTimeout(() => finish(() => {
                xhr.abort();
                reject(new Error(UPLOAD_TIMEOUT_MESSAGE));
            }), stallMs);
        };
        xhr.open("PUT", url);
        for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
        xhr.upload.onprogress = restartClock;
        xhr.onreadystatechange = restartClock;
        xhr.onload = () => finish(() => resolve(xhr.status));
        xhr.onerror = () => finish(() => reject(new Error(UPLOAD_NETWORK_MESSAGE)));
        restartClock();
        xhr.send(body);
    });
}

export interface UploadResult {
    id: string;
    uploadHeaders: Record<string, string>;
    uploadUrl: string;
    fileUrl: string;
    key: string;
}

export async function uploadImage(file: File, folder: string, token: string): Promise<UploadResult> {
    const payload = {
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        folder,
        size: file.size,
    };

    const response = await apiClient(`${API_URL}/uploads/presigned-url`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...authHeaders(token),
        },
        body: JSON.stringify(payload),
    }, token);

    const { id, uploadUrl, uploadHeaders, fileUrl, key } = await handleResponse<UploadResult>(response);

    const status = await putFile(uploadUrl, file, uploadHeaders);
    if (status < 200 || status >= 300) {
        throw new Error(`Upload failed (${status}). Please try again.`);
    }

    const completed = await apiClient(`${API_URL}/uploads/${id}/complete`, { method: 'POST' }, token);
    await handleResponse(completed);
    return { id, uploadUrl, uploadHeaders, fileUrl, key };
}
