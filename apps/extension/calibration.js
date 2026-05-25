// Calibration Logic for Standalone Page
console.log('Standalone Calibration Loaded');

document.addEventListener('DOMContentLoaded', () => {

    // Initialize WebGazer
    if (typeof webgazer !== 'undefined') {
        webgazer.setGazeListener((data, clock) => {
            // Optional: visual feedback
        }).begin();

        webgazer.showVideoPreview(true);
    } else {
        console.error('WebGazer not found');
    }

    // Attach click handlers
    const points = document.querySelectorAll('.point');
    const progressEl = document.getElementById('progress');
    const progressBadge = progressEl?.closest('.cal-progress');

    points.forEach(point => {
        point.addEventListener('click', (e) => {
            const el = e.target;

            el.classList.add('calibrated');

            const rect = el.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;

            webgazer.recordScreenPosition(x, y, 'click');

            // Check progress
            const done = document.querySelectorAll('.calibrated').length;
            if (progressEl) progressEl.textContent = String(done);

            if (done >= 9) {
                if (progressBadge) progressBadge.classList.add('complete');
                setTimeout(() => {
                    // Hide instructions, show success
                    const instructions = document.getElementById('cal-instructions');
                    if (instructions) instructions.style.display = 'none';
                    const success = document.getElementById('cal-success');
                    if (success) success.classList.add('visible');
                    // Hide all dots
                    points.forEach(p => p.style.display = 'none');
                }, 500);
            }
        });
    });
});
