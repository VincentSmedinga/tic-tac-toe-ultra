# The app: screens, router and layout

Read this before adding a screen, an address or something to the menu.
The decisions are in [docs/plan.md](../plan.md), Decisions and Scrolling between screens.

## Screens and the router

- `src/online/route.ts` and `Link.tsx` are a minimal router on `history.pushState`: `/` the start screen, `/samen` the game on one screen, `/bot` a game against one to four bots (see [computer.md](computer.md)), with `/computer` as its old address, `/kamer/<code>` a room, `/huis/<code>` a house (see [house.md](house.md)), `/wereld/<id>` a world (see [world.md](world.md)), `/spellen`, `/spel/<id>`, `/statistieken`, `/instellingen`, `/info`.
- The addresses stay Dutch in every language.
- A new address goes in the router, in `PAGE_PATHS` and in `runWorkerFirst`, see [pwa.md](pwa.md).
- An old address stays in all three and in `OLD_PATHS` (`route.ts`), which puts the address of today in its place without a new history entry (`App.test.tsx`).
- `StartScreen.tsx` is about one thing: "Nieuwe kamer", a room made with what the last one was made with (`getRoomChoice` in `identity.ts`, a classic room for two the first time). A line "2 spelers · 3 × 3, drie op een rij · Aanpassen" opens the number of players, the field picker and "Bom en gum". Joining with a code is one row, "Samen op één scherm" and "Tegen een bot" buttons, a line says whose name is used and links to the settings, and the last line links to Info.
- "Aantal spelers" on the start screen and on `/samen` is `PlayerCount.tsx`: from two up to what the field takes (`maxPlayers`), with "Op dit veld kunnen hooguit {count} spelers." under it when that is fewer than twelve.
- A field that takes fewer players than are chosen makes the number its most (`Game.test.tsx`, `StartScreen.test.tsx`).
- `src/info/InfoPage.tsx` (`/info`) explains the game: a section per subject with links to where it is done, and Over (the version, the fonts, the credit for the map, the code).
- Info is reached from the start screen and the settings page, not from the menu, and belongs to the settings place (`place.ts`).
- Every sentence on Info says what the game does: a change to the rules, the fields, the computer, the house, what is kept, full screen or the looks changes its text in `src/i18n/` too.
- `RoomPage.tsx` is the lobby (code, who is there, free seats, the start button of the first seat, the shape picker) until `isStarted` in `started.ts` says every seat has a shape.
- In the lobby the first seat has "Bot hier" on a free seat and opens a bot's row (`BotRow`) to change it; everybody else reads a bot as text, "Bot 1, Moeilijk, Aanvaller", and "{name} zet de bots erbij." (`RoomPage.test.tsx`).
- A room for a world (`state.lobby`) shows `WorldLobby` instead, on the room's map (`lobby.map`, #182), which its line and the small map's label say ("Wereld · Azië · veld: …", "De kaart van Azië. Gekozen: …"): a small map of the chosen countries, who has which, "Kies op de kaart" (the world screen in `choose` mode, with the others' countries taken), the shape picker and "Start de wereld" for the first seat, which says in words what it waits for and does nothing until everybody has a shape and a country (`aria-disabled`).
- When the room has made its world (`lobby.world`) the page forgets the room and goes to `/wereld/<id>` with `replaceWith`, which takes the room's place in the history: back doesn't return to a room with nothing left to do.
- "Aanpassen" on the start screen has the choice "Eén spel" or "Wereld" (`Choices`); with Wereld the field picker only offers fields a world takes, a small field becomes 7 × 7, and there are at most as many players as the map takes, eight, or sixteen on Eurasia (`worldPlayersMax`, `RoomChoice.world`); a map that takes fewer brings the number down.
- `useRoom` keeps what the room refused of the last message when the screen says so (`refused`: a seat that was just taken), until the next message.
- `game-started` stops the page only for somebody who isn't in the room yet; for somebody who is, it is a change to a bot that came just too late, and the game on the screen goes on (`RoomPage.test.tsx`).
- `OnlineGame.tsx` is the board of a room. It only follows the server's `state` and sends a move or a rematch.
- `useRoom.ts` is one player's connection to a room: first asking whether it exists, then the WebSocket, joining with the token.
- A lost connection is tried again by itself, after 0.5 s growing to 8 s, and at once when the phone wakes up or the network is back; never when the room is gone or full.
- `identity.ts` keeps this browser's token, name and last room in localStorage, with a fallback to memory when storage is off. The start screen offers the way back to the last room while it exists.
- The menu does not leave a room: the seat stays and the start screen offers the way back. Only "Stoppen" on the end-of-game screen leaves: `leave` goes to the room, and when it closes the socket with `CLOSE_LEFT` the page clears the last room (`clearLastRoom`) and goes to the start, or to the house the room was made from (the state's `house`). `RoomPage.tsx` also clears it on the problem `left`.
- "Stoppen" asks first in a room (`OnlineGame.tsx`, "Blijven" has the focus), is disabled while the connection is not open, and on `/samen` (`Game.tsx`) goes to the start at once.
- A seat that left stays in `state.players` with `left`: the room says who left (`online.left`) and not "even weg", shows only the shapes of the round (`config.players`), and offers no rematch when fewer than two are left.
- `play/` is the game on one screen: `Game` starts with `ShapePicker`, once per player, and `LocalPlay` keeps the state with the engine, also against the computer. The player who starts alternates every round.
- `play/FieldPicker.tsx` and `field.ts` choose and describe the field: presets, the fields with an outline, an own field with odd sides and any row that fits (3 to 9), a suggested row.
- A field with an outline is called by its name, never by the size of its box (`fieldLabel`), and a field of your own is always a rectangle (`FieldPicker.test.tsx`).
- The tests drive the room page with a fake socket (`RoomPage.test.tsx`).
- `play/ToolsChoice.tsx` is the card "Bom en gum" under the field picker: on the start screen, one screen, against a bot and the house's invitation, never for a world; `allowsTools` says whether it can be on (`ToolsChoice.test.tsx`).
- `play/ToolsSaid.tsx` says "Met bom en gum" in the lobby and the invitation.
- A game with tools shows `PlayerTools` (`src/play/`) above the field, in the place of the row of the players, on one screen, in a room and in the play mode.
- What a card says comes from the engine (`toolsLeft`), never from the screen's own count (`PlayerTools.test.tsx`).
- The turn is marked on a card with shadows and weight, which take no room, and a name stays on one line, so the board never moves when the turn does.
- With five players or more the card below the strip keeps its room, unseen, once nobody is to play.
- The tools are buttons only in the card of whoever may use them on this screen: the person to move, and in a room your own card on your turn while the room can be reached.
- `useTools` (`src/play/`) holds the tool that is picked up and what it is aimed at, and both screens use it; what can be aimed at and what goes comes from the engine's `removedBy` and `blastCells` (`useTools.test.tsx`).
- A tool is used only with the confirm button below the board (`ToolActions`), whose room is kept while no tool is held.
- A turn that passes, a lost connection and the end of the game put a held tool down, and Escape does so before it closes the play mode, also when it only ends the browser's real full screen.

## Scrolling between screens

- A new screen starts at the top, and back puts the page back, per history entry (`src/online/scroll.ts`, `history.scrollRestoration` is `manual`).
- `navigate()` in `route.ts` pushes its entries through `pushEntry`.
- A view that replaces another with no new address (the picker that becomes the board, the lobby that becomes the game, a game and its replay) calls `useScrollToTop(view)`. A new screen or view you add does the same.
- A state change while playing never moves the page.
- Tests: `scroll.test.tsx`, `RoomPage.test.tsx` and `e2e/scroll.spec.ts`.
- An end-to-end test that reads a place on the page and compares it with one read later waits for the screen and its fonts before the first read (`waitForFonts` in `e2e/fonts.ts`).
  The Drawn look's font makes `/instellingen` 28 px taller when it arrives, so a place read before it is stale.

## Layout and the menu

- The page is `.app` with a `header` (`SiteHeader`: the wordmark), the nav (`MainNav`), and the screen in `main`. There is no footer.
- `MainNav` (`src/layout/`) is a `nav` named "Hoofdmenu" with four links: the start, the games played, the statistics and the settings. The place you are in has `aria-current="page"`; `placeOf` in `place.ts` says which (a replay belongs to the games, a game being played to none).
- It comes right after the header in the page, so the keyboard reaches it first; `order: 1` puts it after the screen.
- It is at the bottom of the window on every screen and at every width, a game and a room included: `position: sticky; bottom: 0`, never `fixed` (`MainNav.test.tsx` reads the CSS for it).
- Sticky keeps it part of the page: at the end of a long page it sits after the content and covers none of it, so a screen needs no room for it.
- It is the one element of the page that sticks to an edge; `src/styles/top-edge.test.ts` refuses any other, besides the layer of the play mode. iOS draws the band behind its toolbar or home bar in the bar's colour, see [appearance.md](appearance.md).
- It is a strip as wide as the window, out of the room `.app` keeps at its sides, in the page colour with a top edge per look; its padding keeps the tabs above `env(safe-area-inset-bottom)` and clear of the side insets.
- On a phone each tab is an icon over its name; from 48 rem the icon is beside the name and the tabs are in the middle; in a window less than 30 rem high it is compact (icon beside name, about 48 px, tabs of 44 by 44 px at least).
- `html` has a `scroll-padding-bottom` a little higher than the bar, so a control that gets the focus is scrolled above it and never behind it (`e2e/appearance.spec.ts`).
- On a touch screen with a text field focused (the on-screen keyboard) it stops sticking, so it neither covers the field nor floats over the page.
- `.app` has `data-screen="game"` on `/samen`, on `/bot` and in a room. Then, on a phone (below 48 rem, or less than 30 rem high), the header shows nothing and keeps the title for screen readers; the Start tab is the way back.
- The layer of the play mode covers it, and makes it `inert` with the rest of the page (see [play-mode.md](play-mode.md)).
- `.app` is as wide as the window; `main` is at most `--app-width` (a look may change it) less the margins.
- A new screen goes in the menu only if it is one of the places you move between all day; anything else is reached from a screen.
- A choice that is kept per device (the look, the language, the name, the app) goes on the settings page, not on the screen it is about.
- Nothing but the menu sticks to the screen, and it never covers the end of a screen, so a control never covers what a screen needs.
- A button is as wide as what is on it.
- A new screen has to look right in all three looks, light and dark, see [appearance.md](appearance.md).
- Every screen has component tests in English and Frisian, see [i18n.md](i18n.md).
- On `/samen` "Wie ben jij?" (`WhoAreYou.tsx`, plain radio buttons) sits above Start: the player this device keeps the play style of, or "Niemand van ons" (the first time, and whenever the chosen place is gone); the choice is kept per device and Start stays one tap.
- "Wis mijn speelstijl" is on the settings page while games are kept, in a card "Bewaarde spellen" that links to the card "Zo speel jij" on Statistieken; see [computer.md](computer.md), Reading a player.
