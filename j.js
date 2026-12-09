
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { execFileSync } = require("node:child_process");

const CLIENT_ID = "yNSW5UvBmb1A5j7qPUtIMuB9Itx3jsOC";
const API = "https://api-v2.soundcloud.com";

async function download(url) {
    const params = new URLSearchParams({
        url,
        client_id: CLIENT_ID
    });

    const response = await fetch(
        `${API}/resolve?${params}`
    );

    if (!response.ok) {
        throw new Error(`Resolve HTTP ${response.status}`);
    }

    const track = await response.json();

    if (track.kind !== "track") {
        throw new Error("URL không phải bài hát.");
    }

    console.log("Tên bài:", track.title);
    console.log("Track ID:", track.id);
    console.log("Tác giả:", track.user?.username);

    if (!track.downloadable) {
        throw new Error("Bài hát không bật quyền tải xuống.");
    }

    const folder = path.join(__dirname, "downloads");

    fs.mkdirSync(folder, { recursive: true });

    const name = track.title
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
        .replace(/[. ]+$/, "")
        .slice(0, 150) || String(track.id);

    const temp = path.join(folder, `${name}.tmp`);
    const output = path.join(folder, `${name}.mp3`);

    console.log("Đang lấy liên kết tải...");

    let audio = await fetch(
        `${API}/tracks/${track.id}/download` +
        `?client_id=${encodeURIComponent(CLIENT_ID)}`
    );

    if (!audio.ok) {
        throw new Error(`Download HTTP ${audio.status}`);
    }

    if (audio.headers.get("content-type")?.includes("json")) {
        const data = await audio.json();

        const downloadUrl = data.redirectUri || data.redirect_url;

        if (!downloadUrl || new URL(downloadUrl).protocol !== "https:") {
            throw new Error("Không tìm thấy URL tải hợp lệ.");
        }

        audio = await fetch(downloadUrl);
    }

    if (!audio.ok || !audio.body) {
        throw new Error("Không thể tải file âm thanh.");
    }

    try {
        await pipeline(
            Readable.fromWeb(audio.body),
            fs.createWriteStream(temp)
        );

        console.log("Đang chuyển sang MP3...");

        execFileSync("ffmpeg", [
            "-y", "-i", temp,
            "-vn", "-codec:a", "libmp3lame",
            "-b:a", "320k", output
        ], { stdio: "inherit" });

        console.log("Tải thành công:", output);
    } finally {
        fs.rmSync(temp, { force: true });
    }
}

const url = process.argv[2];

if (!url) {
    console.log('node download.js "LINK_SOUNDCLOUD"');
} else {
    download(url).catch(error => {
        console.error("Lỗi:", error.message);
        process.exitCode = 1;
    });
}
