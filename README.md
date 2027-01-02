# automate.nickdavenock.pro

A site of one page, and another with the price, for owners of small businesses in Courtenay, Comox and Cumberland. It says in plain words what Nick can
automate for them and what it costs, and they book a free first visit from it.

It has worked when an owner sends a message from the form, sees that it was sent, and Nick's phone shows it.

[Issue 1](https://git.nickdavenock.pro/Thedougler/automate/issues/1) is the specification. Its sub-issues are the pull requests that build the site, in order.
The page is built. Nick approves it next, and then it goes public.

## Work on it

With [mise](https://mise.jdx.dev) installed, clone the repository and set it up:

```sh
git clone https://git.nickdavenock.pro/Thedougler/automate.git
cd automate
mise trust && mise run setup
```

| Command | Does |
|---|---|
| `mise run dev` | shows the page with hot reload |
| `mise run build` | builds the site and `server/automate`, the server that has it inside |
| `mise run test` | runs the unit tests |
| `mise run e2e` | runs the browser tests against the server |
| `mise run ci` | runs every check except the browser tests |
| `mise run lint` | runs the checks that only read files |
| `mise run fmt` | fixes the formatting |

To see the site as visitors get it, run `server/automate` after a build and open <http://localhost:8080>.

On each pull request that changes more than text, CI runs the checks that the change touches. The browser tests run when a
file they read changes, unless they passed with the same files.

## Find your way

- [`PRODUCT.md`](PRODUCT.md): the audience, the promise and the voice
- [`DESIGN.md`](DESIGN.md): the look
- [`docs/server.md`](docs/server.md): what the server answers, and how it is configured
- [`docs/testing.md`](docs/testing.md): what each kind of test covers
- [`GLOSSARY.md`](GLOSSARY.md): the project's words
- [`AGENTS.md`](AGENTS.md): how the site is built, tested and delivered
