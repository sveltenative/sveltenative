---
title: HTML elements
---

Every element gets its default styles from Chromium's user-agent stylesheet, so a `<div>` is a block and a `<button>` is an inline block. A `<ul>` has its bullets and indent on every platform. Form controls are real native controls: an `<input>` or `<textarea>` that takes text is a platform text field, and checkboxes, radios, and `<select>` behave as they do in mobile Safari and Chrome.

<!-- generated: html-elements -->

## Default display

Elements whose default `display` is `block`:

`<address>`, `<article>`, `<aside>`, `<blockquote>`, `<body>`, `<center>`, `<dd>`, `<details>`, `<dialog>`, `<dir>`, `<div>`, `<dl>`, `<dt>`, `<fieldset>`, `<figcaption>`, `<figure>`, `<footer>`, `<form>`, `<h1>`, `<h2>`, `<h3>`, `<h4>`, `<h5>`, `<h6>`, `<header>`, `<hgroup>`, `<hr>`, `<html>`, `<legend>`, `<listing>`, `<main>`, `<menu>`, `<nav>`, `<ol>`, `<optgroup>`, `<option>`, `<p>`, `<plaintext>`, `<pre>`, `<search>`, `<section>`, `<summary>`, `<ul>`, `<xmp>`

Elements whose default `display` is `contents`:

`<slot>`

Elements whose default `display` is `inline-block`:

`<button>`, `<input>`, `<meter>`, `<progress>`, `<select>`, `<textarea>`

Elements whose default `display` is `list-item`:

`<li>`

Elements whose default `display` is `none`:

`<area>`, `<base>`, `<basefont>`, `<datalist>`, `<head>`, `<link>`, `<meta>`, `<noembed>`, `<noframes>`, `<param>`, `<rp>`, `<script>`, `<style>`, `<template>`, `<title>`

Elements whose default `display` is `table`:

`<table>`

Elements whose default `display` is `table-caption`:

`<caption>`

Elements whose default `display` is `table-cell`:

`<td>`, `<th>`

Elements whose default `display` is `table-column`:

`<col>`

Elements whose default `display` is `table-column-group`:

`<colgroup>`

Elements whose default `display` is `table-footer-group`:

`<tfoot>`

Elements whose default `display` is `table-header-group`:

`<thead>`

Elements whose default `display` is `table-row`:

`<tr>`

Elements whose default `display` is `table-row-group`:

`<tbody>`

## Form controls

An `<input>` draws a native text field unless its `type` is one of these:

`checkbox`, `radio`, `hidden`, `button`, `submit`, `reset`, `image`, `file`, `color`, `range`, `date`, `datetime-local`, `month`, `week`, `time`

## SVG

Inline SVG skips these elements:

`<style>`, `<title>`, `<desc>`, `<metadata>`, `<script>`

<!-- end generated -->
