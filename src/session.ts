import { RedditError, USER_AGENT } from "./transport";

const SESSION_URI = "https://www.reddit.com/auth/v2/oauth/access-token/session";

const EDGE_BUCKET = /edgebucket=([^;]+)/;

// The Android app's OAuth client id, with an empty secret.
const CLIENT_AUTHORIZATION = "Basic b2hYcG9xclpZdWIxa2c6";

// Report tokens as expired an hour early so callers renew them before requests fail.
const EXPIRY_MARGIN_SECONDS = 3600;

export type SessionCookie = {
    cookie: string;
    fetch?: typeof fetch;
    loid?: string;
};

export type SessionToken = {
    edgeBucket?: string;
    expiresAt: Date;
    loid?: string;
    token: string;
};

// Exchanges a `reddit_session` cookie for an access token. When given the account's `loid`,
// Reddit keeps it and returns no new one, so the given `loid` is passed back.
export async function exchangeSessionCookie({
    cookie,
    fetch: request = fetch,
    loid,
}: SessionCookie): Promise<SessionToken> {
    const cookies = [`reddit_session=${cookie}`];

    if (loid) {
        cookies.push(`loid=${loid}`);
    }

    const response = await request(SESSION_URI, {
        body: JSON.stringify({
            scopes: ["*", "email", "pii"],
        }),
        credentials: "omit",
        headers: {
            Authorization: CLIENT_AUTHORIZATION,
            "Content-Type": "application/json",
            Cookie: cookies.join("; "),
            "User-Agent": USER_AGENT,
        },
        method: "POST",
    });

    if (!response.ok) {
        throw new RedditError(`Session exchange failed: ${response.status}`, {
            status: response.status,
        });
    }

    const json = (await response.json()) as {
        access_token?: unknown;
        expires_in?: unknown;
    };

    if (typeof json.access_token !== "string" || typeof json.expires_in !== "number") {
        throw new RedditError("Session exchange returned no access token", {
            status: response.status,
        });
    }

    return {
        edgeBucket: EDGE_BUCKET.exec(response.headers.get("set-cookie") ?? "")?.[1],
        expiresAt: new Date(Date.now() + (json.expires_in - EXPIRY_MARGIN_SECONDS) * 1000),
        loid: response.headers.get("x-reddit-loid") ?? loid,
        token: json.access_token,
    };
}
