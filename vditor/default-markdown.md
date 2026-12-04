Vditor is a **WYSIWYG** editor with *Markdown* support.

* If you are new to Markdown, use the toolbar or shortcuts to format
* If you know Markdown, just write it

For more details and usage, see [Vditor - an in-browser Markdown editor](https://ld246.com/article/1549638745630). Suggestions and bug reports are welcome, thank you ❤️

## Tutorial

This is a formatting example that explains how to use **Markdown** properly. It is well worth learning and makes your articles much clearer.

> Quoted text: Markdown is a text formatting syntax inspired

## Syntax guide

### Basic content

This section shows some inline formats, for example:

- **Bold** - `**Bold**`
- *Italic* - `*Italic*`
- ~~Strikethrough~~ - `~~Strikethrough~~`
- `Code mark` - `` `Code mark` ``
- [Hyperlink](https://ld246.com) - `[Hyperlink](https://ld246.com)`
- [username@gmail.com](mailto:username@gmail.com) - `[username@gmail.com](mailto:username@gmail.com)`

### Mentioning users

@Vanessa Use `@User` to mention a user in the content; the mentioned user receives a system notification.

> NOTE:
>
> 1. A space is required after @username
> 2. New users are not allowed to mention others

### Large heading - Heading 3

You can use H1 to H6, starting with ##(N). Use Heading 3 for top-level headings in posts or replies rather than 1 or 2, because 1 is the site level and 2 is the post title level.

> NOTE: don't forget the space after #!

#### Heading 4

##### Heading 5

###### Heading 6

### Images

```
![alt text](http://image-path.png)
![alt text](http://image-path.png "Image title")
```

Copy and paste to upload directly.

### Code blocks

#### Plain

```
*emphasize*    **strong**
_emphasize_    __strong__
var a = 1
```

#### Syntax highlighting

Add a language name after ``` to get syntax highlighting, for example:

##### Go highlighting demo

```go
package main

import "fmt"

func main() {
	fmt.Println("Hello, world")
}
```

##### Java highlighting demo

```java
public class HelloWorld {

    public static void main(String[] args) {
        System.out.println("Hello World!");
    }

}
```

> Tip: supported language names include: `ruby`, `python`, `js`, `html`, `erb`, `css`, `coffee`, `bash`, `json`, `yml`, `xml` ...

### Ordered, unordered and task lists

#### Unordered list

- Java
  - Spring
    - IoC
    - AOP
- Go
  - gofmt
  - Wide
- Node.js
  - Koa
  - Express

#### Ordered list

1. Node.js
   1. Express
   2. Koa
   3. Sails
2. Go
   1. gofmt
   2. Wide
3. Java
   1. Latke
   2. IDEA

#### Task list

- [X] Release Sym
- [X] Release Solo
- [ ] Book the dentist

### Tables

Use a table to present data.

| header 1 | header 2 |
| -------- | -------- |
| cell 1   | cell 2   |
| cell 3   | cell 4   |
| cell 5   | cell 6   |

### Hidden details

<details>
<summary>This is the summary.</summary>
This is the detail.
</details>

### Paragraphs

A blank line splits content into paragraphs, which is easier to read. (This is the first paragraph)

Blank lines matter a lot in Markdown formatting. (This is the second paragraph)

### Link references

[Link text][link-id]

[link-id]: https://b3log.org
```
[Link text][link-id]

[link-id]: https://b3log.org
```

### Math formulas

Multi-line formula block:

$$
\frac{1}{
  \Bigl(\sqrt{\phi \sqrt{5}}-\phi\Bigr) e^{
  \frac25 \pi}} = 1+\frac{e^{-2\pi}} {1+\frac{e^{-4\pi}} {
    1+\frac{e^{-6\pi}}
    {1+\frac{e^{-8\pi}}{1+\cdots}}
  }
}
$$

Inline formula:

The formula $a^2 + b^2 = \color{red}c^2$ is inline.

### Flowchart

```mermaid
graph TB
    c1-->a2
    subgraph one
    a1-->a2
    end
    subgraph two
    b1-->b2
    end
    subgraph three
    c1-->c2
    end
```

### Sequence diagram

```mermaid
sequenceDiagram
    Alice->>John: Hello John, how are you?
    loop Every minute
        John-->>Alice: Great!
    end
```

### Gantt chart

```mermaid
gantt
    title A Gantt Diagram
    dateFormat  YYYY-MM-DD
    section Section
    A task           :a1, 2019-01-01, 30d
    Another task     :after a1  , 20d
    section Another
    Task in sec      :2019-01-12  , 12d
    another task      : 24d
```

### Multimedia

Links to v.qq.com, youtube.com, youku.com, coub.com, facebook.com/video, dailymotion.com, .mp4, .m4v, .ogg, .ogv, .webm, .mp3 and .wav are parsed.

https://v.qq.com/x/cover/zf2z0xpqcculhcz/y0016tj0qvh.html

### Footnotes

Here is a footnote reference[^1], and here is another one[^bignote].

[^1]: The first footnote definition.
    
[^bignote]: A footnote definition can contain several paragraphs.
    
       Indented paragraphs are part of this footnote definition.
    
       ```
       Code blocks can be used.
       ```
       Other inline syntax works too, such as **bold** and [links](https://b3log.org).
    
```
Here is a footnote reference[^1], and here is another one[^bignote].
[^1]: The first footnote definition.
[^bignote]: A footnote definition can contain several paragraphs.

    Indented paragraphs are part of this footnote definition.

    ```
    Code blocks can be used.
    ```

    Other inline syntax works too, such as **bold** and [links](https://b3log.org).
```

## Shortcuts

The editor supports many shortcuts, see [keyboard shortcuts](https://ld246.com/article/1474030007391) (or press "`?` "😼)
