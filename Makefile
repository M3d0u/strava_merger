launch:
	uv run python main.py

lint:
	uv run pre-commit run --all-files

demo:
	uv run python main.py --demo --port 8503
