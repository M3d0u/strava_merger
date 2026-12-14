"""Exchange a fresh authorization code locally, without storing credentials in Git."""

from getpass import getpass

import requests


def main() -> None:
    client_id = input("Strava client ID: ").strip()
    client_secret = getpass("Strava client secret: ").strip()
    code = getpass("One-time authorization code: ").strip()
    response = requests.post(
        "https://www.strava.com/oauth/token",
        data={"client_id": client_id, "client_secret": client_secret, "code": code, "grant_type": "authorization_code"},
        timeout=15,
    )
    response.raise_for_status()
    print("New Refresh Token:", response.json()["refresh_token"])


if __name__ == "__main__":
    main()
