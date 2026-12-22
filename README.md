# Notion TUI

I tried to make notion's terminal version for fetching, editing, pushing actual pages using official API keys.


## About this project
This is my first terminal related project btw.

Before introducing to features i want u to understand that how does this works.
In very Simple Language
There are endpoints given official by notion from which we can get access too certain things from our workspace like access to page markdown, query database, pages ,, etc.
So i have connected them all to terminal providing user interface using 'INK' (it is react based tool used for building command line interface, tui)
But it was not easy as explaination 


I have took reference of this project for designing ui--> https://github.com/Panandika/notion-tui/



### Obstacles that took hours to get resolve
1) You might think that it is so easy to just take data from api and render it in terminal, but noooo.. 
Notion doesn't store pages in .txt format or something like in simple markdown - They use blocks which are stored in datasource. So think like one line like this "________" is different block and just space between two blocks is another block

So take every block and writing renderer for each block would take me months to build it.

2) So I discovered that notion officially provides api for returning markdown of page (But there was a twist)
That markdown was not simple markdown but it was notion-flavoured markdown format. So it means i need to make some changes in it to convert it in simple markdown and render it in terminal using another tool called 
markdown-it. and successfully rendered it in right side of tui


3) Then I thought to let users use thier own text editor to edit that notion page displayed on tui. Earlier I was thinking to make my own text editor in this project only (but yk it would take me a another month)




## This are required before running this project on your system 
- Node.js 20 or newer
- A Notion integration token
- Developer Mode enabled in Notion.



# Features included
I am listing just some of major features which took me way too much time to build
1) Rendering of the notion page from notion-flavoured-markdown
2) Sidebar containing all major pages and some databases from your workspace
3) Edit mode - Yes u can edit the page and save it which will automaticall update to notion database too
4) Special to-do mode - you can update all todo listed on that page.
5) You can also search in the workspace 
6) Every keybind is shown on the screen when neccessary 
7) special keybind for toggling sidebar (ctrl + b) --> inspired from vs code

## Installation
I was surprised when I got to know that I can publish this project on npm which anyone can download using single command 


1) Go to terminal 

Following command will install notion-tui.

```sh
npm install --global notion-tui

```

Or run it without a global install:

```sh
npx --yes notion-tui
```

Or simply

```sh
npm i notion-tui
```


#Connect your notion workspace
(put your notion workspace key after that --token)
```sh
notion-tui --token ntn_******
```


run following command to open interactive workspace

```sh
notiontui
```

###  To quit the program just press 'q';


# How to get your workspace api key (TOKEN)

1) Open Notion and navigate to Settings --->  Developer Mode.

2) Then enable Developer Mode.

3) Open the Developer section in your sidebar.

4) Navigate to Personal access tokens.

(if  u don't find personal access token page this is link  https://www.notion.so/developers/tokens)

5) Create a new token and select the required API capabilities.

6) Copy your token and thats your token which u need to put in that command as guided in Installation section above.


The token is saved in `~/.config/notion-tui/config.yaml`; 

To change the token, run `notiontui auth set` again. 


Check whether a credential is configured without displaying it:

```sh
notiontui auth status
```

Remove the saved token with:

```sh
notiontui auth remove
```

## Usage

```sh
notiontui                  # --> Open the interactive workspace
notiontui auth             # --> Save or update your token
notiontui auth status      # --> Check credential availability
notiontui --help           # --> Get help
```

Press `?` in the app for the keyboard reference. 

Use `--readonly` to prevent changes to Notion. 

You can also configure a default database, cache directory, theme, read-only mode, and key bindings in `~/.config/notion-tui/config.yaml`.

## Configuration example

```yaml
notion_token: "your-integration-token"
default_database: "your-database-id"
readonly: false
cache_dir: "~/.cache/notion-tui"
theme: auto
```


## Development

just run following commands

```sh
npm install
npm run dev
npm run typecheck
npm run build
```



# Screenshots
![alt text](image-1.png)

![alt text](image-2.png)

edit with your own editor 
![alt text](image-3.png)