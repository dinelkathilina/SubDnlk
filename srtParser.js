/**
 * Parses an SRT string into an array of objects.
 * Handles SRT timestamps like: 00:00:15,000 --> 00:00:18,500
 */
function parseSrt(srtData) {
    const blocks = srtData.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\n+/);
    const parsed = [];

    blocks.forEach(block => {
        if (!block.trim()) return;
        const lines = block.split('\n');
        if (lines.length >= 3) {
            const id = parseInt(lines[0].trim(), 10);
            const timeStr = lines[1].trim();
            const textLines = lines.slice(2);
            
            // Clean up potentially malformed text
            let text = textLines.join('<br/>').replace(/<[^>]+>/g, '').trim(); 
            // We strip HTML tags from subs so they render safely
            
            const timeRegex = /(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})/;
            const match = timeRegex.exec(timeStr);
            
            if (match) {
                const startMs = 
                    (parseInt(match[1]) * 3600000) + 
                    (parseInt(match[2]) * 60000) + 
                    (parseInt(match[3]) * 1000) + 
                    parseInt(match[4]);
                    
                const endMs = 
                    (parseInt(match[5]) * 3600000) + 
                    (parseInt(match[6]) * 60000) + 
                    (parseInt(match[7]) * 1000) + 
                    parseInt(match[8]);

                parsed.push({
                    id: id || parsed.length + 1,
                    startMs: startMs,
                    endMs: endMs,
                    originalStartMs: startMs,
                    originalEndMs: endMs,
                    text: text
                });
            }
        }
    });

    return parsed;
}

/**
 * Formats MS back to a readable MM:SS string for the UI
 */
function formatMsToTime(ms) {
    let seconds = Math.floor((ms / 1000) % 60);
    let minutes = Math.floor((ms / (1000 * 60)) % 60);
    let hours = Math.floor((ms / (1000 * 60 * 60)) % 24);

    hours = (hours < 10) ? "0" + hours : hours;
    minutes = (minutes < 10) ? "0" + minutes : minutes;
    seconds = (seconds < 10) ? "0" + seconds : seconds;

    if (hours === "00") return minutes + ":" + seconds;
    return hours + ":" + minutes + ":" + seconds;
}
