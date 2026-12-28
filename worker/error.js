// Every admin error is sent the same way: { "error": "what went wrong" }
export const error = (status, message) => Response.json({ error: message }, { status });
