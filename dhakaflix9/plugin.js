(function() {
    /**
     * @typedef {Object} Response
     * @property {boolean} success
     * @property {any} [data]
     * @property {string} [errorCode]
     * @property {string} [message]
     */

    /**
     * @type {import('@skystream/sdk').Manifest}
     */
    // var manifest is injected at runtime

    const SERVER_NAME = "DHAKA-FLIX-9";
    const TV_SERIES_KEYWORDS = ["Awards", "WWE", "KOREAN", "Documentary", "Anime"];

    const MAIN_PAGE_CATEGORIES = [
        { path: "Anime & Cartoon TV Series/Anime-TV Series ♥  A  —  F/", title: "Anime TV Series" },
        { path: "KOREAN TV & WEB Series/", title: "KOREAN TV & WEB Series" },
        { path: "Documentary/", title: "Documentary" },
        { path: "Awards & TV Shows/# TV SPECIAL & SHOWS/", title: "TV SPECIAL & SHOWS" },
        { path: "Awards & TV Shows/# AWARDS/", title: "Awards" },
        { path: "WWE & AEW Wrestling/WWE Wrestling/(2025) PPV/", title: "WWE PPV" },
        { path: "WWE & AEW Wrestling/WWE Wrestling/", title: "WWE" }
    ];

    function getCommonHeaders() {
        return {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
            "Referer": `${manifest.baseUrl}/${SERVER_NAME}/`
        };
    }

    async function fetchText(url, options) {
        const headers = options && options.headers ? options.headers : getCommonHeaders();
        const response = await http_get(url, headers);
        if (!response || response.status >= 400) {
            throw new Error("HTTP " + (response ? response.status : "UNKNOWN") + " for " + url);
        }
        return typeof response.body === "string" ? response.body : JSON.stringify(response.body || "");
    }

    async function fetchJson(url, options) {
        const method = options && options.method ? String(options.method).toUpperCase() : "GET";
        const headers = options && options.headers ? options.headers : getCommonHeaders();

        if (method === "POST") {
            const response = await http_post(url, headers, options && options.body ? options.body : "");
            if (!response || response.status >= 400) {
                throw new Error("HTTP " + (response ? response.status : "UNKNOWN") + " for " + url);
            }
            return JSON.parse(typeof response.body === "string" ? response.body : JSON.stringify(response.body || {}));
        }

        const response = await http_get(url, headers);
        if (!response || response.status >= 400) {
            throw new Error("HTTP " + (response ? response.status : "UNKNOWN") + " for " + url);
        }
        return JSON.parse(typeof response.body === "string" ? response.body : JSON.stringify(response.body || {}));
    }

    function ensureAbsoluteUrl(href) {
        if (!href) return "";
        if (/^https?:\/\//i.test(href)) return href;
        if (href.startsWith("/")) return manifest.baseUrl + href;
        return manifest.baseUrl + "/" + href;
    }

    function decodeHtml(text) {
        if (!text) return "";
        return text
            .replace(/&nbsp;/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, "\"")
            .replace(/&#39;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)));
    }

    function nameFromUrl(href) {
        try {
            const decoded = decodeURIComponent(href);
            const match = decoded.match(/.*\/([^\/]+)(?:\/[^\/]*)*$/);
            return match ? match[1] : decoded;
        } catch (e) {
            const match = href.match(/.*\/([^\/]+)(?:\/[^\/]*)*$/);
            return match ? match[1] : href;
        }
    }

    function containsAny(text, keywords) {
        if (!text || !keywords || keywords.length === 0) return false;
        const lower = text.toLowerCase();
        for (const keyword of keywords) {
            if (lower.includes(String(keyword).toLowerCase())) return true;
        }
        return false;
    }

    function encodePathSegments(path) {
        return String(path)
            .split("/")
            .map(segment => encodeURIComponent(segment))
            .join("/");
    }

    function extractRows(html) {
        const rows = [];
        if (!html) return rows;
        const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/gi;
        let rowMatch;
        while ((rowMatch = rowRegex.exec(html)) !== null) {
            const row = rowMatch[0];
            const linkMatch = row.match(/<td[^>]*class="fb-n"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
            if (!linkMatch) continue;
            const href = linkMatch[1];
            const rawText = linkMatch[2] || "";
            const text = decodeHtml(rawText.replace(/<[^>]*>/g, "").trim());
            if (href === ".." || text === "Parent Directory") continue;
            const isFolder = /alt="folder"/i.test(row);
            const isFile = /\.(mkv|mp4)(\?|#|\")/i.test(href) || /\.(mkv|mp4)$/i.test(href);
            rows.push({ href, text, isFolder, isFile });
        }
        return rows;
    }

    async function getPosterUrl(folderUrl) {
        try {
            const html = await fetchText(folderUrl);
            const imageMatch = html.match(/<a[^>]*href="([^"]+\.(png|jpe?g))"/i);
            return imageMatch ? ensureAbsoluteUrl(imageMatch[1]) : "";
        } catch (e) {
            return "";
        }
    }

    function toHomeItem(row) {
        const title = row.text || nameFromUrl(row.href);
        const dubbed = /dual/i.test(title);
        const subbed = /esub/i.test(title);
        const folderUrl = ensureAbsoluteUrl(row.href);
        return {
            url: folderUrl,
            title: title,
            posterUrl: "",
            type: "movie",
            tags: [dubbed ? "Dubbed" : "", subbed ? "Subbed" : ""].filter(Boolean)
        };
    }

    async function collectHomeData() {
        const home = {};

        for (const category of MAIN_PAGE_CATEGORIES) {
            const url = `${manifest.baseUrl}/${SERVER_NAME}/${encodePathSegments(category.path)}`;
            try {
                const html = await fetchText(url);
                const rows = extractRows(html).slice(0, 12);
                const items = rows.map(toHomeItem).filter(item => item.title);

                for (const item of items) {
                    item.posterUrl = await getPosterUrl(item.url);
                }

                if (items.length > 0) {
                    home[category.title] = items.map(item => new MultimediaItem(item));
                }
            } catch (e) {
                console.log("Home fetch failed for " + category.title + ": " + e);
            }
        }

        return home;
    }

    /**
     * Loads the home screen categories.
     * @param {(res: Response) => void} cb
     */
    async function getHome(cb) {
        try {
            const home = await collectHomeData();
            cb({ success: true, data: home });
        } catch (e) {
            cb({ success: false, errorCode: "PARSE_ERROR", message: String(e && e.stack ? e.stack : e) });
        }
    }

    async function searchInternal(query) {
        const body = {
            action: "get",
            search: {
                href: `/${SERVER_NAME}/`,
                pattern: query,
                ignorecase: true
            }
        };

        const url = `${manifest.baseUrl}/${SERVER_NAME}/`;
        const data = await fetchJson(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": getCommonHeaders()["User-Agent"],
                "Referer": getCommonHeaders()["Referer"]
            },
            body: JSON.stringify(body)
        });

        const results = [];
        const list = data && data.search ? data.search : [];

        for (let i = 0; i < list.length && results.length < 40; i++) {
            const post = list[i];
            if (post && (post.size === null || typeof post.size === "undefined")) {
                const href = post.href || "";
                const name = nameFromUrl(href);
                const dubbed = /dual/i.test(name);
                const subbed = /esub/i.test(name);
                const folderUrl = ensureAbsoluteUrl(href);
                const posterUrl = await getPosterUrl(folderUrl);
                results.push(new MultimediaItem({
                    title: name,
                    url: folderUrl,
                    posterUrl: posterUrl,
                    type: "movie",
                    tags: [dubbed ? "Dubbed" : "", subbed ? "Subbed" : ""].filter(Boolean)
                }));
            }
        }

        return results;
    }

    /**
     * Searches for media items.
     * @param {string} query
     * @param {(res: Response) => void} cb
     */
    async function search(query, cb) {
        try {
            const results = await searchInternal(query);
            cb({ success: true, data: results });
        } catch (e) {
            cb({ success: false, errorCode: "SEARCH_ERROR", message: String(e && e.stack ? e.stack : e) });
        }
    }

    async function seasonExtractor(url, episodes, seasonNum, posterUrl) {
        const html = await fetchText(url);
        const rows = extractRows(html);
        let episodeNum = 0;
        for (const row of rows) {
            if (!row.isFile) continue;
            episodeNum++;
            episodes.push(new Episode({
                name: row.text || ("Episode " + episodeNum),
                url: ensureAbsoluteUrl(row.href),
                season: seasonNum,
                episode: episodeNum,
                posterUrl: posterUrl,
                dubStatus: "none"
            }));
        }
    }

    /**
     * Loads details for a specific media item.
     * @param {string} url
     * @param {(res: Response) => void} cb
     */
    async function load(url, cb) {
        try {
            const html = await fetchText(url);
            const imageMatch = html.match(/<a[^>]*href="([^"]+\.(png|jpe?g))"/i);
            const posterUrl = imageMatch ? ensureAbsoluteUrl(imageMatch[1]) : "";
            const rows = extractRows(html);

            if (containsAny(url, TV_SERIES_KEYWORDS)) {
                const episodes = [];
                let seasonNum = 0;
                const title = nameFromUrl(url);

                for (const row of rows) {
                    const link = ensureAbsoluteUrl(row.href);
                    if (row.isFolder) {
                        seasonNum++;
                        await seasonExtractor(link, episodes, seasonNum, posterUrl);
                    } else if (row.isFile) {
                        episodes.push(new Episode({
                            name: row.text || ("Episode " + (episodes.length + 1)),
                            url: link,
                            season: 1,
                            episode: episodes.length + 1,
                            posterUrl: posterUrl,
                            dubStatus: "none"
                        }));
                    }
                }

                if (episodes.length === 0) {
                    episodes.push(new Episode({
                        name: title,
                        url: url,
                        season: 1,
                        episode: 1,
                        posterUrl: posterUrl,
                        dubStatus: "none"
                    }));
                }

                cb({
                    success: true,
                    data: new MultimediaItem({
                        url: url,
                        title: title,
                        posterUrl: posterUrl,
                        description: "",
                        score: 0,
                        type: "series",
                        episodes: episodes
                    })
                });
                return;
            }

            let movieRow = null;
            for (const row of rows) {
                if (row.isFile) {
                    movieRow = row;
                    break;
                }
            }

            const title = movieRow ? (movieRow.text || nameFromUrl(movieRow.href)) : nameFromUrl(url);
            const link = movieRow ? ensureAbsoluteUrl(movieRow.href) : url;

            cb({
                success: true,
                data: new MultimediaItem({
                    url: url,
                    title: title,
                    posterUrl: posterUrl,
                    description: "",
                    score: 0,
                    type: "movie",
                    episodes: [
                        new Episode({
                            name: title,
                            url: link,
                            season: 1,
                            episode: 1,
                            posterUrl: posterUrl,
                            dubStatus: "none"
                        })
                    ]
                })
            });
        } catch (e) {
            cb({ success: false, errorCode: "LOAD_ERROR", message: String(e && e.stack ? e.stack : e) });
        }
    }

    /**
     * Resolves streams for a specific media item or episode.
     * @param {string} url
     * @param {(res: Response) => void} cb
     */
    async function loadStreams(url, cb) {
        try {
            cb({
                success: true,
                data: [
                    new StreamResult({
                        url: url,
                        quality: "Auto",
                        headers: getCommonHeaders()
                    })
                ]
            });
        } catch (e) {
            cb({ success: false, errorCode: "STREAM_ERROR", message: String(e && e.stack ? e.stack : e) });
        }
    }

    globalThis.getHome = getHome;
    globalThis.search = search;
    globalThis.load = load;
    globalThis.loadStreams = loadStreams;
})();
