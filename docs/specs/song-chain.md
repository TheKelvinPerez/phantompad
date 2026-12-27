# Song chain

Status: approved by Kavaziel on 23 December 2026. Design comes first, in Doop.

## Problem

I move between Ableton, PhantomPad and ChatGPT while making a song. Nothing shows
which step I'm on, how long I've been there or how much time the song has taken.
Picking at lyrics and looking for new hooks can go on forever.

## Solution

A thin chain across the pad, shown only for notes I mark as songs. It shows every
step, lights up the current one and counts down its time. PhantomPad already
floats over Ableton, so the chain is always in sight.

| Step | Time |
|---|---|
| Beat | 45 min |
| Freestyle | 20 min |
| Mine | 20 min |
| Write | 45 min |
| Record | 45 min |
| Fit the beat | 30 min |
| Rough mix | 20 min |

## Requirements

**C1.** As a user, I want to see my song as a chain, so that I know what is next
- Accept: a song note shows all seven steps with the current one lit and its time left (evidence: screenshot)
- Accept: the chain is off until I choose Show song steps for a song, and Hide song steps pauses the timer and keeps its times (evidence: test)
- Accept: other notes look exactly as they do today (evidence: test)

**C2.** As a user, I want a timer I can always see, start and pause, so that it never interrupts the music
- Accept: the time left is always visible on a song note, in Write, Preview, Song and Cue (evidence: screenshot)
- Accept: one button starts, pauses and resumes the timer, and a paused timer looks clearly paused (evidence: test)
- Accept: Next step moves on (evidence: test)
- Accept: when time ends the chain changes color and offers Next step or 10 more minutes, with no sound and without taking focus from Ableton (evidence: manual QA)

**C3.** As a user, I want to go back or skip, so that the chain fits how songs really go
- Accept: clicking any step makes it current and keeps the time already spent (evidence: test)

**C4.** As a user, I want a 20 hour limit for each song, so that I move on
- Accept: the total working time shows beside the chain, and at 20 hours it asks me to finish the song or save its best parts (evidence: test)
- Accept: only time with the timer running counts (evidence: test)

**C5.** As a user, I want my place kept, so that I can take a break
- Accept: closing the app pauses the timer, and reopening the note shows the same step and times (evidence: test)
- Accept: renaming or moving the note inside PhantomPad keeps its times (evidence: test)
- Accept: timer data never appears in the lyrics (evidence: test)

**C6.** As a user, I want to see where time goes, so that I can improve my workflow
- Accept: after a song is finished, it shows planned and real time for each step (evidence: screenshot)
- Accept: after three finished songs, it names the slowest step and offers to change that step's time (evidence: test)

**C7.** As a user, I want to change the steps, so that the chain stays mine
- Accept: I can rename, add, remove, reorder and retime steps, and songs already started keep theirs (evidence: test)

## Out of Scope

- Reading from or controlling Ableton
- Writing or suggesting lyrics
- Streaks and scores

## Further Notes

The step times are first guesses. The 20 hour limit and timed recipes come from
ill.Gates: https://www.youtube.com/watch?v=XVQ8c19unnM and
https://www.youtube.com/watch?v=fq9mBBp8Wns
