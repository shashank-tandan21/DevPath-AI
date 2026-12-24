import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
# Set before main is imported: tests must never touch the real lessons, key or AI service
os.environ |= {"DATA_DIR": tempfile.mkdtemp(), "OPENAI_API_KEY": "test", "GEMINI_API_KEY": "", "GOOGLE_CLIENT_ID": "", "GOOGLE_CLIENT_SECRET": "", "QDRANT_URL": "", "RENDER": "", "APP_URL": "", "OPENAI_BASE_URL": "http://localhost:9/v1"}
