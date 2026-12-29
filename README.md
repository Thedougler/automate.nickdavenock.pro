# automate.nickdavenock.pro

A one-page site for owners of small businesses in Courtenay, Comox and Cumberland. It says in plain words what Nick can
automate for them and what it costs, and they book a free first visit from it.

It has worked when an owner sends a message from the form, sees that it was sent, and Nick's phone shows it.

[Issue 1](https://git.nickdavenock.pro/Thedougler/automate/issues/1) is the specification. Its sub-issues are the pull requests that build the site, in order.
There is no site code yet: [issue 3](https://git.nickdavenock.pro/Thedougler/automate/issues/3) adds the first screen.

## Work on it

With [mise](https://mise.jdx.dev) installed, clone the repository and set it up:

```sh
git clone https://git.nickdavenock.pro/Thedougler/automate.git
cd automate
mise trust && mise run setup
```

| Command | Does |
|---|---|
| `mise run ci` | runs every check |
| `mise run lint` | runs the checks that only read files |
| `mise run fmt` | fixes the formatting |

CI runs the same checks on every pull request.

## Find your way

- [`PRODUCT.md`](PRODUCT.md): the audience, the promise and the voice
- [`GLOSSARY.md`](GLOSSARY.md): the project's words
- [`AGENTS.md`](AGENTS.md): how the site is built, tested and delivered
