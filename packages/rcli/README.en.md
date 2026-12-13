# RCLI

A concise and efficient command-line tool to help developers quickly execute daily development tasks.

## Features

- **Git-related commands**
  - `git diff-get`: Retrieve differences between two commits
  - `git log`: View Git commit history

- **Memory command**: Persistent clipboard functionality
  - `memory set`: Store content
  - `memory get`: Retrieve content
  - `memory remove`: Delete specified content
  - `memory clear`: Clear all content

- **Seek command**: Multi-level directory project finder
- **Record command**: Recording-related functionality
- **Test command**: Testing assistance features
- **Version command**: Version management
- **Default command**: Quickly run npm scripts

## Tech Stack

- TypeScript
- Node.js
- Rollup (build tool)

## Installation

```bash
npm install -g rcli
```

Or using yarn:

```bash
yarn global add rcli
```

## Usage

```bash
# View help
rcli --help

# Run a specific command
rcli
```