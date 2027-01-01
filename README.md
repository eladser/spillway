# spillway

**[spillway.eladser.dev](https://spillway.eladser.dev)**

An erupting volcano in one HTML file. Drag on the slope to dig a channel and the lava follows it.

![A volcano at dusk. Lava runs down a channel dug by hand and a dead tree beside it is on fire](poster.jpg)

- Left drag or one finger digs. Right drag, two fingers or the arrow keys look around. M mutes.
- The lava is simulated on a 1024 by 1024 grid, 720 to 1080 steps a second. It has depth and heat, cools to a crust and pools behind obstacles. A deep enough channel takes most of the river with it, and dead trees burn and fall when you lead lava past them.
- The rock, smoke, trees, sky and sound are all made in code when the page opens. `index.html` is 89 KB, 31 KB zipped, with no libraries, models or textures.

It needs WebGPU: a current Chrome, Edge or Safari 26. Browsers without it play a recording. The page times your graphics card while it warms up, picks one of four quality levels and changes it if the frame rate drops. Add `?q=0` to `?q=3` to pin one.

## Frame times

GPU time per frame at 1920x1080 on an RTX 5090, median of the opening view:

| Level | Resolution | Time |
|---|---|---|
| 0 | 50% | 1.4 ms |
| 1 | 67% | 2.8 ms |
| 2 | 85% | 5.8 ms |
| 3 | 100% | 6.3 ms |

## Run it

Open `index.html` from disk, or serve the folder.

`tools/check.mjs` runs the page checks and `tools/clip.mjs` films it. Both need Node 24 and a Chrome started with `--remote-debugging-port=9444`; filming also needs ffmpeg.

## License

[MIT](LICENSE)
