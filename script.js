const testPanel = document.querySelector(".test-area");
const testArea = document.querySelector("#test-area");
const originText = document.querySelector("#origin-text p");
const resetButton = document.querySelector("#reset");
const theTimer = document.querySelector(".timer");
const wpmDisplay = document.querySelector("#wpm");
const errorDisplay = document.querySelector("#errors");
const statusDisplay = document.querySelector("#typing-status");
const passageLength = document.querySelector("#passage-length");
const scoreSlots = document.querySelectorAll(".score-time");
const scoreNote = document.querySelector("#score-note");

// All six passages are 100 characters, so elapsed times are comparable.
const passages = [
    "A corgi chased a leaf across the quad. When the wind died down, he carried it back like a tiny flag.",
    "The arcade lights went on at dusk. Maya slid a coin into the machine and waited for the first round.",
    "A pencil rolled across the desk. It stopped at the edge of a sketch of the park from the day before.",
    "The last bus pulled away from campus. Two friends crossed the quiet quad and took the long way home.",
    "At sunset the tide washed over our tracks. We left one last row of footprints on the walk back home.",
    "Four friends met at the trailhead at dawn. By noon they could see the whole valley from a flat rock."
];

const scoreKey = "comp484.typing-test.best-times.v1";
let storageAvailable = true;
let bestTimes = loadBestTimes();
let run;

// Derive the clock from elapsed time. A delayed browser tick cannot slow it down.
function formatTime(milliseconds) {
    const ticks = Math.floor(milliseconds / 10);
    const minutes = Math.floor(ticks / 6000);
    const seconds = Math.floor(ticks / 100) % 60;
    const hundredths = ticks % 100;
    return [minutes, seconds, hundredths]
        .map(number => String(number).padStart(2, "0"))
        .join(":");
}

function updateMetrics(milliseconds) {
    const words = testArea.value.length / 5;
    const minutes = milliseconds / 60000;
    const wpm = minutes > 0 ? Math.round(words / minutes) : 0;
    theTimer.textContent = formatTime(milliseconds);
    wpmDisplay.textContent = wpm;
}

function setFeedback(state, message) {
    testPanel.dataset.state = state;
    // Announce state changes once, instead of repeating them on every keystroke.
    if (statusDisplay.textContent !== message) {
        statusDisplay.textContent = message;
    }
}

function rankTimes(times) {
    return times.filter(time => Number.isFinite(time) && time > 0)
        .sort((first, second) => first - second)
        .slice(0, 3);
}

function loadBestTimes() {
    let saved;
    try {
        saved = localStorage.getItem(scoreKey);
    } catch {
        storageAvailable = false;
        return [];
    }

    // If saved data is missing or damaged, the next finish starts a fresh list.
    try {
        const times = JSON.parse(saved);
        return Array.isArray(times) ? rankTimes(times) : [];
    } catch {
        return [];
    }
}

function showBestTimes() {
    scoreSlots.forEach((slot, index) => {
        const time = bestTimes[index];
        slot.textContent = time === undefined ? "--:--:--" : formatTime(time);
        slot.classList.toggle("empty", time === undefined);
    });
    scoreNote.hidden = bestTimes.length > 0 && storageAvailable;
    scoreNote.textContent = storageAvailable
        ? "Finish a passage to record your first time."
        : "Browser storage is unavailable. Scores last for this visit.";
}

function recordTime(milliseconds) {
    bestTimes = rankTimes([...bestTimes, milliseconds]);
    if (storageAvailable) {
        try {
            localStorage.setItem(scoreKey, JSON.stringify(bestTimes));
        } catch {
            storageAvailable = false;
        }
    }
    showBestTimes();
}

function countNewErrors(event, text) {
    // Deleting, undoing, or moving the caret is not a new typing mistake.
    const type = event.inputType || "";
    if (type.startsWith("delete") || type.startsWith("history")) return;

    // The caret lands just after an insertion. Compare only the new characters,
    // even when the user pastes text or replaces a selection in the middle.
    const end = testArea.selectionEnd;
    let start = run.editStart;
    if (typeof event.data === "string") {
        start = Math.max(0, end - event.data.length);
    } else if (start === null) {
        start = 0;
        while (start < end && run.previousText[start] === text[start]) start++;
    }
    for (let index = start; index < end; index++) {
        if (text[index] !== run.passage[index]) run.errors++;
    }
}

function startTimer() {
    run.startedAt = run.editTime ?? performance.now();
    run.timerId = setInterval(() => updateMetrics(performance.now() - run.startedAt), 10);
}

function checkTyping(event) {
    if (run.complete) return;
    const text = testArea.value;
    if (run.startedAt === null && text.length > 0) startTimer();
    countNewErrors(event, text);
    errorDisplay.textContent = run.errors;
    run.previousText = text;
    run.editStart = null;
    run.editTime = null;

    const elapsed = run.startedAt === null ? 0 : performance.now() - run.startedAt;
    if (text === run.passage) {
        clearInterval(run.timerId);
        run.complete = true;
        testArea.readOnly = true;
        // A whole passage can arrive in one edit. The shortest shown time is one tick.
        const finalTime = Math.max(10, elapsed);
        updateMetrics(finalTime);
        setFeedback("complete", "Passage complete!");
        recordTime(finalTime);
        return;
    }

    updateMetrics(elapsed);
    if (text.length === 0) {
        setFeedback("ready", run.startedAt === null ? "Ready to type" : "Clock running");
    } else if (run.passage.startsWith(text)) {
        setFeedback("correct", "Matching so far");
    } else {
        setFeedback("mistake", "Check your typing");
    }
}

function resetTest(focusInput) {
    clearInterval(run?.timerId);
    // Exclude the current passage so Start Over always presents a different one.
    const choices = passages.filter(passage => passage !== run?.passage);
    const passage = choices[Math.floor(Math.random() * choices.length)];
    run = {
        passage, startedAt: null, timerId: null, complete: false, errors: 0,
        previousText: "", editStart: null, editTime: null
    };

    originText.textContent = passage;
    passageLength.textContent = passage.length + " characters";
    testArea.readOnly = false;
    testArea.value = "";
    errorDisplay.textContent = "0";
    updateMetrics(0);
    setFeedback("ready", "Ready to type");
    if (focusInput) testArea.focus();
}

// Capture the edit location before the browser changes the selection. The input
// event then supplies the updated value for keyboard, mobile, and paste edits.
testArea.addEventListener("beforeinput", () => {
    run.editStart = testArea.selectionStart;
    run.editTime = performance.now();
});
testArea.addEventListener("input", checkTyping);
resetButton.addEventListener("click", () => resetTest(true));
window.addEventListener("storage", event => {
    if (event.key === scoreKey || event.key === null) {
        bestTimes = loadBestTimes();
        showBestTimes();
    }
});

resetTest(false);
showBestTimes();
