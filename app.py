from textual.app import App, ComposeResult
from textual.widgets import Footer, Markdown, Placeholder

HELP = "Meow, This is my first message on TUI"


class NotionTUI(App):
    def compose(self) -> ComposeResult:
        yield Markdown(HELP)
    

if __name__ == "__main__":
    app = NotionTUI()
    app.run()
