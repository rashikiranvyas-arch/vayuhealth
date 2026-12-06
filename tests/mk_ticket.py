import os, json, urllib.request
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
H = {"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"}
def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method, headers=H)
    return json.load(urllib.request.urlopen(req))
users = bapi("/users?email_address=vayu%2Bclerk_test%40example.com", None, "GET")
user = users[0] if users else bapi("/users", {"email_address": ["vayu+clerk_test@example.com"], "password": "Test-pass-12345!", "skip_password_checks": True, "first_name": "Aarav", "last_name": "Mehta"})
print("TICKET", bapi("/sign_in_tokens", {"user_id": user["id"], "expires_in_seconds": 3000})["token"])
s = bapi("/sessions", {"user_id": user["id"]})
print("JWT", bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3000})["jwt"])
