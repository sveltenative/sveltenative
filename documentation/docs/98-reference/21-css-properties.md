---
title: CSS properties
---

The native core parses every declaration in your styles and keeps the ones it supports. A declaration it can't apply is a [compiler warning](compiler-warnings) (the web build still applies it, and the native app ignores it, just as a browser ignores a property it doesn't know).

The tables are generated from the core itself: for each property, the generator tries every value its syntax allows and records which ones the core accepts. A type in angle brackets, such as `<length-percentage>` or `<color>`, means the core accepts values of that type, including `calc()` where CSS allows it. Properties marked as accepted with no effect parse without a warning, but they don't change anything on native platforms, usually because the platform handles that behavior itself.

@include .generated/css-properties.md
