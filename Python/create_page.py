import json
import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()

NOTION_API_KEY = os.getenv("NOTION_API_KEY")


if not NOTION_API_KEY:
    sys.exit("Notion API key is missing")


title = input("Enter the page name").strip()
if not title:
    sys.exit("Title cannot be empty")

print("Enter Markdown contnet. Finish ")

# Request 
payload = {
    "parent": {t}
}