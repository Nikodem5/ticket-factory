# Security

The factory starts agents that run commands on your computer, so please report problems privately: [open a security report](https://github.com/Nikodem5/ticket-factory/security/advisories/new) instead of a public issue.

Only the newest version on `main` gets fixes.

## What it does on your computer and on GitHub

- The script runs the setup, check and test commands from the plan you approved, with your user permissions.
- Agents run with the permissions that T3 Code gives them. A worktree keeps their changes apart, but it is not a sandbox.
- Plans, reports and the state of each run are stored in `~/.factory`.
- After you approve a plan, it creates issues, pushes the feature branch and opens a pull request with your GitHub login. They are public if the repository is. A plan with `"github": false` does none of this.
- Code and tickets are sent to the providers of the models you use. The script itself contacts only GitHub, through Git and the GitHub CLI.
