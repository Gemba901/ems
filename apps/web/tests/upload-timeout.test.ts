import { test } from "node:test";
import assert from "node:assert/strict";
import { putFile, UPLOAD_NETWORK_MESSAGE, UPLOAD_TIMEOUT_MESSAGE } from "../services/uploads.service";

/** A stand-in for XMLHttpRequest that the test drives by hand. */
class FakeXhr {
    status = 0;
    upload: { onprogress: (() => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onreadystatechange: (() => void) | null = null;
    opened: [string, string] | null = null;
    headers: Record<string, string> = {};
    sent: unknown = null;
    aborted = false;
    open(method: string, url: string) { this.opened = [method, url]; }
    setRequestHeader(name: string, value: string) { this.headers[name] = value; }
    send(body: unknown) { this.sent = body; }
    abort() { this.aborted = true; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const file = new Blob(["logo"], { type: "image/png" });
function start(stallMs: number) {
    const xhr = new FakeXhr();
    const result = putFile("https://files.example.test/bucket/key", file,
        { "Content-Type": "image/png", "If-None-Match": "*" }, stallMs,
        () => xhr as unknown as XMLHttpRequest);
    return { xhr, result };
}

test("sends the file to the presigned URL with its signed headers", async () => {
    const { xhr, result } = start(1000);
    assert.deepEqual(xhr.opened, ["PUT", "https://files.example.test/bucket/key"]);
    assert.deepEqual(xhr.headers, { "Content-Type": "image/png", "If-None-Match": "*" });
    assert.equal(xhr.sent, file);
    xhr.status = 200;
    xhr.onload!();
    assert.equal(await result, 200);
});

test("gives up with a clear message when the storage server never answers", async () => {
    const { xhr, result } = start(30);
    await assert.rejects(result, { message: UPLOAD_TIMEOUT_MESSAGE });
    assert.equal(xhr.aborted, true);
});

test("keeps waiting while the upload is still making progress", async () => {
    const { xhr, result } = start(40);
    for (let i = 0; i < 4; i++) {
        await sleep(25);
        xhr.upload.onprogress!();
    }
    xhr.status = 200;
    xhr.onload!();
    assert.equal(await result, 200);
    assert.equal(xhr.aborted, false);
});

test("reports a network failure instead of hanging", async () => {
    const { xhr, result } = start(1000);
    xhr.onerror!();
    await assert.rejects(result, { message: UPLOAD_NETWORK_MESSAGE });
});

test("returns the storage server's error status to the caller", async () => {
    const { xhr, result } = start(1000);
    xhr.status = 403;
    xhr.onload!();
    assert.equal(await result, 403);
});
