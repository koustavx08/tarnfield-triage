---
name: Tarnfield Triage
description: A daily work tool where one four-part diamond shows where the risk is.
colors:
  page: "#e6ebf2"
  panel: "#ffffff"
  ink: "#14181f"
  soft: "#4a5667"
  line: "#d6dee9"
  line-strong: "#b4c0d0"
  field: "#6f7e93"
  wash: "#eff3f8"
  act: "#0b3f8f"
  act-dark: "#072d69"
  act-wash: "#e2ebf9"
  on-act: "#d3e0f6"
  pass: "#17734a"
  pass-wash: "#dff2e8"
  ask: "#7a4c00"
  ask-fill: "#f2b01e"
  ask-wash: "#fdf0d0"
  refer: "#5b3fb8"
  refer-wash: "#ebe6fa"
  decline: "#b8261c"
  decline-wash: "#fbe5e2"
  mark: "#ffe27a"
typography:
  headline:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 900
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
    lineHeight: 1.375
  body:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  sm: "8px"
  md: "12px"
  lg: "20px"
  xl: "32px"
components:
  button-main:
    backgroundColor: "{colors.act}"
    textColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "10px 16px 6px"
  button-main-hover:
    backgroundColor: "{colors.act-dark}"
  button-plain:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.lg}"
    padding: "20px"
  tag-pass:
    backgroundColor: "{colors.pass}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
  tag-ask:
    backgroundColor: "{colors.ask-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  tag-refer:
    backgroundColor: "{colors.refer}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
  tag-decline:
    backgroundColor: "{colors.decline}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
---
# Design System: Tarnfield Triage

## Overview

**Creative North Star: "The Hazard Placard"**

A placard tells a person what is dangerous, and where, before they open anything. Each submission carries one: a diamond in four parts, coloured by the worst check result in that area. Everything around it stays quiet, so the diamond is the first thing read.

The product is used all day at an office desk. It is dense, flat and plain, and it uses controls people already know.

**Key Characteristics:**
- One diamond per submission, in the same place on every screen.
- Strong colour means a check result or something you can do. Nothing else is coloured.
- White panels on a grey-blue ground, with no borders or shadows.

## Colors

Safety-sign colours on a cool, pale ground.

### Primary
- **Placard Blue** (#0b3f8f): the menu, the band over the next step, the main button, links and focus.
- **Placard Blue, pressed** (#072d69): hover on the main button and the menu.
- **Blue Wash** (#e2ebf9): source links, the chosen fact, neutral status tags.
- **Menu Text** (#d3e0f6): quiet text on Placard Blue.

### Check results
- **Safety Green** (#17734a): the result Pass and the outcome Quote.
- **Safety Yellow** (#f2b01e): the result Ask, with ink on it, never white.
- **Safety Yellow, as text** (#7a4c00): Ask written on a light ground.
- **Referral Violet** (#5b3fb8): the result and outcome Refer.
- **Safety Red** (#b8261c): the result and outcome Decline, late work and errors.

### Neutral
- **Office Grey-Blue** (#e6ebf2): the ground behind every panel.
- **Panel White** (#ffffff): panels, fields and documents.
- **Ink** (#14181f): text, and the frame of the diamond.
- **Quiet Ink** (#4a5667): labels and hints.
- **Hairline** (#d6dee9): row dividers.
- **Firm Line** (#b4c0d0): plain button edges, unlit parts of an area mark.
- **Field Edge** (#6f7e93): input borders.
- **Inset Grey** (#eff3f8): the document well, inline forms, unchecked parts of the diamond.
- **Highlighter** (#ffe27a): the quoted words in a source document.

### Named Rules
**The Result Colour Rule.** Green, yellow, violet and red belong to results, outcomes, lateness and errors. They are never decoration.

**The Sign Rule.** A result colour always comes with its own drawn sign: tick, question mark, up arrow or cross. Lateness and errors are written in words.

## Typography

**Font:** Overpass (with system-ui), for everything. It descends from road-sign lettering, so it stays clear at small sizes and heavy weights.

### Hierarchy
- **Headline** (900, 1.75rem, 1.25): one per page.
- **Title** (800, 1.125rem, 1.375): panel headings.
- **Body** (400, 15px, 1.5): running text, at most 65ch in page introductions.
- **Label** (700, 13px): tags, source links and table headings.

Numbers in tables use equal-width figures. Overpass sits high in its line, so buttons, tags and menu items carry slightly more padding above than below.

## Layout

From 1024px the menu is a 13rem column on the left. Below that it is a bar across the top. Content is at most 72rem wide, or 1500px on the queue, submissions, records and overview.

A submission has two columns from 1180px: the work on the left, the original documents beside it. Below that the documents open in a drawer from the right. The queue is a table when its container is at least 56rem wide, and stacked blocks when it is not.

## Elevation & Depth

Flat. Depth comes from white on grey-blue. Only the document drawer covers the page, over a dimmed backdrop.

## Shapes

The diamond is the one distinctive shape: the logo, the placard and the area marks. Everything else is a rectangle with 4px (tags), 6px (controls) or 8px (panels) corners.

## Components

### Placard
Information on top, property on the right, loss history on the left, operations below. A dark frame holds four parts. Before the checks run it is pale and empty. On a submission it is large, and each part jumps to the check that decided its colour. The list beside it does the same for the keyboard and screen readers.

### Area mark
The diamond with one part filled in. It marks which area a check belongs to.

### Next step
The panel with a blue band. There is one per submission, and it holds what the signed-in person can do now.

### Buttons
At least 40px high with 6px corners. **Main** is blue and is the step that moves work on. **Plain** is white with a firm line. **Quiet** is blue text.

### Tags
Result tags are solid, with a sign. Status tags are a pale wash without one.

### Inputs
White, at least 40px high, with a field-edge border. Hover turns the border blue. Focus is a 2px blue outline, or white on the blue menu.

### Navigation
Bold text on blue. The current page is a white block with blue text.

## Do's and Don'ts

### Do:
- **Do** keep the four areas in the same positions everywhere.
- **Do** give a wide table its own scroll area, so the page never scrolls sideways.
- **Do** put ink, not white, on yellow.

### Don't:
- **Don't** use a result colour without its sign or a word.
- **Don't** put a box inside a panel to group text. Use a heading or a hairline.
- **Don't** add shadows or borders to panels.
