# What to check in a review

`npm run check` covers formatting and behaviour. These points need judgement.

## Changes to `settings.mjs` or `remote-guard.mjs`

These two files keep real data safe. Review each change to them before it is pushed.

- **Start from the harm, not from the code:** how could a click in the local app still change data on another computer? Go through requests, forms, new tabs, frames, WebSockets, service workers, redirects, and the scenario's own routes.
- **Then look for normal use that is now blocked:** which everyday address, request or login would be refused by mistake?
- Each answer that turns out to be real gets a test. For one about an address, add a line to `addresses.test.mjs`.
- When the code can't tell, it refuses.

## Every change

- **A fix has a test that fails without it.** Put the bug back for a moment to see it fail.
- **Prove a claim by running it.** A finding from a review, also from another model, is a guess until the real script shows it.
- **An error tells an agent what to do next:** what is wrong, in which file, and the command or setting that fixes it.
- **The README promises only what was tried.** Its table "What was tried so far" changes together with what was tried.
