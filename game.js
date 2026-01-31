// game.js
(function() {
    'use strict';

    // ===== CONSTANTS =====
    const WORLD_WIDTH = 720;
    const WORLD_HEIGHT = 1280;
    const TOP_UI_ZONE = { y1: 0, y2: 140 };
    const PLAY_ZONE = { y1: 140, y2: 1080 };
    const BOTTOM_UI_ZONE = { y1: 1080, y2: 1280 };

    const STATES = {
        BOOT: 'BOOT',
        LEVEL1: 'LEVEL1',
        LEVEL2: 'LEVEL2',
        LEVEL3: 'LEVEL3',
        LEVEL4: 'LEVEL4',
        LEVEL5: 'LEVEL5',
        LEVEL_TRANSITION: 'LEVEL_TRANSITION',
        ENDING: 'ENDING'
    };

    // ===== GLOBALS =====
    let canvas, ctx;
    let scale = 1;
    let offsetX = 0, offsetY = 0;
    let currentState = STATES.BOOT;
    let audioEnabled = true;
    let audioContext = null;
    let gameStarted = false;
    let idleTimer = 0;
    const IDLE_THRESHOLD = 300; // 5 seconds at 60fps

    // ===== BROS STATE =====
    const bros = [];
    const BRO_COUNT = 9;
    let leaderX = WORLD_WIDTH / 2;
    let leaderY = PLAY_ZONE.y1 + 200;

    // ===== LEVEL STATE =====
    let levelState = {};
    let transitionTimer = 0;
    let transitionEndLine = '';

    // ===== UI ELEMENTS =====
    const ui = {
        instructionCard: null,
        hintBar: null,
        subtitleBar: null,
        audioToggle: null,
        hintArrows: null,
        orientationBanner: null,
        dismissBanner: null,
        endingScreen: null,
        playAgain: null
    };

    // ===== AUDIO SYSTEM =====
    const AudioSystem = {
        ctx: null,
        
        init() {
            if (!window.AudioContext && !window.webkitAudioContext) return;
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        },

        resume() {
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
        },

        play(type, params = {}) {
            if (!audioEnabled || !this.ctx) return;
            this.resume();

            const now = this.ctx.currentTime;
            
            switch(type) {
                case 'splash':
                    this.playTone(200, 50, 0.3, 0.3, 'sine', now);
                    break;
                case 'groan':
                    this.playTone(80 + Math.random() * 40, 60, 0.2, 0.5, 'sawtooth', now);
                    break;
                case 'pop':
                    this.playTone(800, 100, 0.5, 0.1, 'square', now);
                    break;
                case 'deepVoice':
                    this.playTone(60 + Math.random() * 30, 50, 0.3, 0.5, 'sawtooth', now);
                    break;
                case 'wheeze':
                    this.playTone(300, 200, 0.15, 0.2, 'square', now);
                    break;
                case 'grow':
                    this.playTone(100, 600, 0.3, 0.5, 'sine', now);
                    break;
                case 'bonk':
                    this.playTone(150, 80, 0.4, 0.15, 'square', now);
                    break;
                case 'chord':
                    this.playChord(params.chord, now);
                    break;
                case 'plunk':
                    this.playTone(100, 90, 0.3, 0.2, 'triangle', now);
                    break;
                case 'wind':
                    this.playWind(params.duration || 2);
                    break;
                case 'heavenly':
                    this.playTone(523.25, 400, 0.2, 2, 'sine', now);
                    break;
            }
        },

        playTone(startFreq, endFreq, gain, duration, type, time) {
            const osc = this.ctx.createOscillator();
            const gainNode = this.ctx.createGain();
            osc.connect(gainNode);
            gainNode.connect(this.ctx.destination);
            osc.type = type || 'sine';
            osc.frequency.setValueAtTime(startFreq, time);
            if (endFreq !== startFreq) {
                osc.frequency.exponentialRampToValueAtTime(endFreq, time + duration);
            }
            gainNode.gain.setValueAtTime(gain, time);
            gainNode.gain.exponentialRampToValueAtTime(0.01, time + duration);
            osc.start(time);
            osc.stop(time + duration);
        },

        playChord(chord, time) {
            const chords = {
                'D': [146.83, 185.00, 220.00],
                'A': [110.00, 138.59, 164.81],
                'G': [98.00, 123.47, 146.83]
            };
            const frequencies = chords[chord] || chords['D'];
            frequencies.forEach((freq, i) => {
                setTimeout(() => {
                    this.playTone(freq, freq, 0.15, 0.8, 'sine', time);
                }, i * 20);
            });
        },

        playWind(duration) {
            if (!this.ctx) return;
            const now = this.ctx.currentTime;
            const bufferSize = this.ctx.sampleRate * duration;
            const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * 0.1;
            }
            const source = this.ctx.createBufferSource();
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 500;
            const gainNode = this.ctx.createGain();
            gainNode.gain.setValueAtTime(0.05, now);
            source.buffer = buffer;
            source.connect(filter);
            filter.connect(gainNode);
            gainNode.connect(this.ctx.destination);
            source.start(now);
        },

        speak(text) {
            if (!audioEnabled) return;
            
            // Try Web Speech API
            if ('speechSynthesis' in window) {
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.rate = 0.8;
                utterance.pitch = 0.9;
                utterance.volume = 0.7;
                speechSynthesis.speak(utterance);
            } else {
                // Fallback: beep pattern
                this.playTone(300, 350, 0.2, 0.5, 'sine', this.ctx?.currentTime || 0);
            }
        }
    };

    // ===== BRO CLASS =====
    class Bro {
        constructor(id) {
            this.id = id;
            this.x = leaderX + (Math.random() - 0.5) * 100;
            this.y = leaderY + (Math.random() - 0.5) * 100;
            this.targetX = this.x;
            this.targetY = this.y;
            this.vx = 0;
            this.vy = 0;
            this.hasShorts = true;
            this.inTub = false;
            this.bigEyes = false;
            this.eyeSize = 1;
            this.hasSuit = false;
            this.stars = [];
            this.traits = new Set();
            this.beardShape = Math.random() > 0.5 ? 'round' : 'square';
            this.bellySize = 0.8 + Math.random() * 0.4;
            this.voicePitch = 0.8 + Math.random() * 0.4;
            this.dragging = false;
            this.shortsX = this.x;
            this.shortsY = this.y + 35;
        }

        update() {
            if (!this.dragging) {
                // Rubber-band to target with lag
                const dx = this.targetX - this.x;
                const dy = this.targetY - this.y;
                this.vx += dx * 0.05;
                this.vy += dy * 0.05;
                this.vx *= 0.85;
                this.vy *= 0.85;
                this.x += this.vx;
                this.y += this.vy;
            }

            // Update shorts position if attached
            if (this.hasShorts && !levelState.draggingShorts) {
                this.shortsX = this.x;
                this.shortsY = this.y + 35;
            }

            // Eye size animation
            if (this.bigEyes && this.eyeSize < 3) {
                this.eyeSize += 0.05;
            }

            // Update stars
            if (this.stars.length > 0) {
                this.stars.forEach(star => {
                    star.rotation += 0.1;
                    star.life--;
                });
                this.stars = this.stars.filter(s => s.life > 0);
            }
        }

        draw(ctx) {
            ctx.save();
            ctx.translate(this.x, this.y);

            // Body
            ctx.fillStyle = this.hasSuit ? '#FFD700' : '#FFA07A';
            ctx.fillRect(-15 * this.bellySize, 0, 30 * this.bellySize, 50);

            // Head
            ctx.fillStyle = '#FDBCB4';
            ctx.beginPath();
            ctx.arc(0, -10, 20, 0, Math.PI * 2);
            ctx.fill();

            // Beard
            ctx.fillStyle = '#654321';
            if (this.beardShape === 'round') {
                ctx.beginPath();
                ctx.arc(0, 5, 15, 0, Math.PI);
                ctx.fill();
            } else {
                ctx.fillRect(-12, 0, 24, 15);
            }

            // Eyes
            const eyeSize = this.bigEyes ? 15 * this.eyeSize : 5;
            ctx.fillStyle = 'white';
            ctx.beginPath();
            ctx.arc(-8, -15, eyeSize, 0, Math.PI * 2);
            ctx.arc(8, -15, eyeSize, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = 'black';
            ctx.beginPath();
            ctx.arc(-8, -15, eyeSize * 0.5, 0, Math.PI * 2);
            ctx.arc(8, -15, eyeSize * 0.5, 0, Math.PI * 2);
            ctx.fill();

            // Shorts if wearing
            if (this.hasShorts && !this.inTub) {
                ctx.fillStyle = '#4169E1';
                ctx.fillRect(-15 * this.bellySize, 35, 30 * this.bellySize, 20);
            }

            // Pixelated area if no shorts and not in tub
            if (!this.hasShorts && !this.inTub) {
                ctx.fillStyle = '#FFB6C1';
                for (let px = 0; px < 3; px++) {
                    for (let py = 0; py < 2; py++) {
                        ctx.fillRect(-12 + px * 8, 35 + py * 8, 6, 6);
                    }
                }
            }

            // Stars
            this.stars.forEach(star => {
                ctx.save();
                ctx.translate(star.x, star.y);
                ctx.rotate(star.rotation);
                ctx.fillStyle = '#FFD700';
                ctx.beginPath();
                for (let i = 0; i < 5; i++) {
                    const angle = (i * 4 * Math.PI) / 5;
                    ctx.lineTo(Math.cos(angle) * 8, Math.sin(angle) * 8);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            });

            ctx.restore();
        }

        drawShorts(ctx) {
            if (!this.hasShorts) return;
            ctx.fillStyle = '#4169E1';
            ctx.fillRect(this.shortsX - 15, this.shortsY, 30, 20);
        }
    }

    // ===== LEVEL DEFINITIONS =====
    const LevelManager = {
        level1: {
            name: 'HOT TUB ARRIVAL',
            instruction: 'Drag shorts off. Drag bros into tub. Wait 10 seconds.',
            hint: 'Drag → Tub → Wait',
            narratorStart: 'Remove what covers them. Place each brother in the warm tub. Wait ten seconds.',
            narratorIdle: 'Drag a bro into the tub.',
            peacefulEnd: 'They soaked. This is enough for now.',

            init() {
                levelState = {
                    inTub: [],
                    soakTime: 0,
                    draggingBro: null,
                    draggingShorts: null,
                    tubBounds: {
                        x: WORLD_WIDTH / 2 - 180,
                        y: PLAY_ZONE.y1 + 620,
                        width: 360,
                        height: 180
                    },
                    bubbles: []
                };
                bros.forEach(b => {
                    b.inTub = false;
                    b.hasShorts = true;
                });
                for (let i = 0; i < 20; i++) {
                    levelState.bubbles.push({
                        x: Math.random() * 360,
                        y: Math.random() * 180,
                        r: 2 + Math.random() * 4,
                        vy: -0.5 - Math.random()
                    });
                }
            },

            update(dt) {
                bros.forEach(b => b.update());

                // Update bubbles
                levelState.bubbles.forEach(bubble => {
                    bubble.y += bubble.vy;
                    if (bubble.y < -10) {
                        bubble.y = 180 + 10;
                        bubble.x = Math.random() * 360;
                    }
                });

                // Check all in tub
                const allInTub = bros.every(b => b.inTub);
                if (allInTub && levelState.inTub.length === BRO_COUNT) {
                    levelState.soakTime++;
                    if (levelState.soakTime % 60 === 0) {
                        AudioSystem.play('splash');
                        AudioSystem.play('groan');
                    }
                    if (levelState.soakTime >= 600) {
                        enterLevelTransition(this.peacefulEnd, STATES.LEVEL2);
                    }
                } else {
                    levelState.soakTime = 0;
                }
            },

            render(ctx) {
                // Background
                ctx.fillStyle = '#DEB887';
                ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

                // Mountain
                ctx.fillStyle = '#8B7355';
                ctx.beginPath();
                ctx.moveTo(0, PLAY_ZONE.y1 + 400);
                ctx.lineTo(WORLD_WIDTH * 0.3, PLAY_ZONE.y1 + 50);
                ctx.lineTo(WORLD_WIDTH * 0.6, PLAY_ZONE.y1 + 400);
                ctx.fill();

                // Snow
                ctx.fillStyle = 'white';
                ctx.beginPath();
                ctx.moveTo(WORLD_WIDTH * 0.25, PLAY_ZONE.y1 + 150);
                ctx.lineTo(WORLD_WIDTH * 0.3, PLAY_ZONE.y1 + 50);
                ctx.lineTo(WORLD_WIDTH * 0.35, PLAY_ZONE.y1 + 150);
                ctx.fill();

                // Hot tub
                const tub = levelState.tubBounds;
                ctx.fillStyle = '#8B4513';
                ctx.fillRect(tub.x - 10, tub.y - 10, tub.width + 20, tub.height + 20);
                ctx.fillStyle = '#4682B4';
                ctx.fillRect(tub.x, tub.y, tub.width, tub.height);

                // Bubbles
                levelState.bubbles.forEach(b => {
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                    ctx.beginPath();
                    ctx.arc(tub.x + b.x, tub.y + b.y, b.r, 0, Math.PI * 2);
                    ctx.fill();
                });

                // Bros in tub
                bros.forEach(b => {
                    if (b.inTub) {
                        ctx.save();
                        ctx.translate(0, 0);
                        b.draw(ctx);
                        ctx.restore();
                    }
                });

                // Shorts (if not attached)
                bros.forEach(b => {
                    if (!b.inTub) {
                        b.drawShorts(ctx);
                    }
                });

                // Bros not in tub
                bros.forEach(b => {
                    if (!b.inTub && !b.hasShorts) {
                        b.draw(ctx);
                    } else if (!b.inTub && b.hasShorts) {
                        b.draw(ctx);
                    }
                });

                // Progress text
                ctx.fillStyle = 'black';
                ctx.font = 'bold 28px Comic Sans MS';
                ctx.strokeStyle = 'white';
                ctx.lineWidth = 5;
                const inTubCount = bros.filter(b => b.inTub).length;
                ctx.strokeText(`Bros in tub: ${inTubCount}/9`, 30, TOP_UI_ZONE.y2 + 50);
                ctx.fillText(`Bros in tub: ${inTubCount}/9`, 30, TOP_UI_ZONE.y2 + 50);
                if (inTubCount === 9) {
                    ctx.strokeText(`Soaking: ${Math.floor(levelState.soakTime/60)}/10s`, 30, TOP_UI_ZONE.y2 + 90);
                    ctx.fillText(`Soaking: ${Math.floor(levelState.soakTime/60)}/10s`, 30, TOP_UI_ZONE.y2 + 90);
                }
            },

            handleInput(type, x, y) {
                if (type === 'down') {
                    // Check shorts drag
                    bros.forEach(b => {
                        if (b.hasShorts) {
                            const dx = x - b.shortsX;
                            const dy = y - b.shortsY;
                            if (Math.hypot(dx, dy) < 48) {
                                levelState.draggingShorts = b;
                                idleTimer = 0;
                            }
                        }
                    });

                    // Check bro drag
                    if (!levelState.draggingShorts) {
                        bros.forEach(b => {
                            if (!b.inTub) {
                                const dx = x - b.x;
                                const dy = y - b.y;
                                if (Math.hypot(dx, dy) < 48) {
                                    levelState.draggingBro = b;
                                    b.dragging = true;
                                    idleTimer = 0;
                                }
                            }
                        });
                    }
                } else if (type === 'move') {
                    if (levelState.draggingShorts) {
                        levelState.draggingShorts.shortsX = x;
                        levelState.draggingShorts.shortsY = y;
                    }
                    if (levelState.draggingBro) {
                        levelState.draggingBro.x = x;
                        levelState.draggingBro.y = y;
                    }
                } else if (type === 'up') {
                    if (levelState.draggingShorts) {
                        const b = levelState.draggingShorts;
                        const dist = Math.hypot(b.shortsX - b.x, b.shortsY - (b.y + 35));
                        if (dist > 100) {
                            b.hasShorts = false;
                            AudioSystem.play('pop');
                        }
                        levelState.draggingShorts = null;
                    }
                    if (levelState.draggingBro) {
                        const b = levelState.draggingBro;
                        b.dragging = false;
                        // Check tub snap
                        const tub = levelState.tubBounds;
                        if (x > tub.x && x < tub.x + tub.width && y > tub.y && y < tub.y + tub.height) {
                            b.inTub = true;
                            b.x = tub.x + tub.width / 2 + (b.id % 3 - 1) * 80;
                            b.y = tub.y + 90;
                            if (!levelState.inTub.includes(b.id)) {
                                levelState.inTub.push(b.id);
                                AudioSystem.play('splash');
                            }
                        } else {
                            b.targetX = leaderX + (b.id % 3 - 1) * 80;
                            b.targetY = leaderY + Math.floor(b.id / 3) * 80;
                        }
                        levelState.draggingBro = null;
                    }
                }
            }
        },

        level2: {
            name: 'BALLOON INHALATION',
            instruction: 'Drag a balloon to each mouth. Hold to inhale. Deep voice is normal.',
            hint: 'Balloon → Mouth (hold)',
            narratorStart: 'Invite the balloon to the mouth. Hold steady. Accept the deep voice.',
            narratorIdle: 'Drag a balloon to a mouth and hold.',
            peacefulEnd: 'The breath was taken. The sound changed.',

            init() {
                levelState = {
                    balloons: [],
                    inhaled: [],
                    draggingBalloon: null,
                    holdTimer: 0,
                    holdTarget: null
                };
                // Position bros
                bros.forEach((b, i) => {
                    b.inTub = false;
                    b.targetX = 120 + (i % 3) * 240;
                    b.targetY = PLAY_ZONE.y1 + 200 + Math.floor(i / 3) * 180;
                    b.x = b.targetX + (Math.random() - 0.5) * 20;
                    b.y = b.targetY + (Math.random() - 0.5) * 20;
                });
                // Spawn balloons
                for (let i = 0; i < 12; i++) {
                    levelState.balloons.push({
                        id: i,
                        x: BOTTOM_UI_ZONE.y1 + 50 + (i % 4) * 180,
                        y: BOTTOM_UI_ZONE.y1 + 100 + Math.floor(i / 4) * 80,
                        active: true
                    });
                }
            },

            update(dt) {
                bros.forEach(b => b.update());

                if (levelState.holdTarget && levelState.draggingBalloon) {
                    const bro = levelState.holdTarget;
                    const balloon = levelState.draggingBalloon;
                    const dx = balloon.x - bro.x;
                    const dy = balloon.y - (bro.y - 10);
                    if (Math.hypot(dx, dy) < 48) {
                        levelState.holdTimer++;
                        if (levelState.holdTimer >= 48) {
                            // Success
                            if (!levelState.inhaled.includes(bro.id)) {
                                levelState.inhaled.push(bro.id);
                                AudioSystem.play('pop');
                                AudioSystem.play('deepVoice');
                            }
                            balloon.active = false;
                            levelState.draggingBalloon = null;
                            levelState.holdTarget = null;
                            levelState.holdTimer = 0;
                        }
                    } else {
                        levelState.holdTimer = 0;
                    }
                }

                if (levelState.inhaled.length >= BRO_COUNT) {
                    enterLevelTransition(this.peacefulEnd, STATES.LEVEL3);
                }
            },

            render(ctx) {
                ctx.fillStyle = '#DEB887';
                ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

                // Balloons in tray
                levelState.balloons.forEach(balloon => {
                    if (balloon.active) {
                        ctx.fillStyle = '#FF1493';
                        ctx.beginPath();
                        ctx.arc(balloon.x, balloon.y, 30, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.strokeStyle = '#333';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(balloon.x, balloon.y + 30);
                        ctx.lineTo(balloon.x, balloon.y + 60);
                        ctx.stroke();
                    }
                });

                // Bros
                bros.forEach(b => b.draw(ctx));

                // Dragging balloon
                if (levelState.draggingBalloon) {
                    const b = levelState.draggingBalloon;
                    ctx.fillStyle = '#FF69B4';
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, 30, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Progress
                ctx.fillStyle = 'black';
                ctx.font = 'bold 28px Comic Sans MS';
                ctx.strokeStyle = 'white';
                ctx.lineWidth = 5;
                ctx.strokeText(`Bros inhaled: ${levelState.inhaled.length}/9`, 30, TOP_UI_ZONE.y2 + 50);
                ctx.fillText(`Bros inhaled: ${levelState.inhaled.length}/9`, 30, TOP_UI_ZONE.y2 + 50);
            },

            handleInput(type, x, y) {
                if (type === 'down') {
                    levelState.balloons.forEach(balloon => {
                        if (balloon.active) {
                            const dx = x - balloon.x;
                            const dy = y - balloon.y;
                            if (Math.hypot(dx, dy) < 48) {
                                levelState.draggingBalloon = balloon;
                                idleTimer = 0;
                            }
                        }
                    });
                } else if (type === 'move') {
                    if (levelState.draggingBalloon) {
                        levelState.draggingBalloon.x = x;
                        levelState.draggingBalloon.y = y;
                        // Check mouth proximity
                        bros.forEach(b => {
                            const dx = x - b.x;
                            const dy = y - (b.y - 10);
                            if (Math.hypot(dx, dy) < 48) {
                                levelState.holdTarget = b;
                            }
                        });
                    }
                } else if (type === 'up') {
                    if (levelState.draggingBalloon) {
                        const balloon = levelState.draggingBalloon;
                        // Check if near mouth
                        let success = false;
                        bros.forEach(b => {
                            const dx = balloon.x - b.x;
                            const dy = balloon.y - (b.y - 10);
                            if (Math.hypot(dx, dy) < 48 && levelState.holdTimer >= 48) {
                                success = true;
                            }
                        });
                        if (!success && levelState.holdTimer < 48) {
                            // Mess up
                            const nearestBro = bros.reduce((closest, b) => {
                                const dist = Math.hypot(balloon.x - b.x, balloon.y - b.y);
                                return dist < closest.dist ? {bro: b, dist} : closest;
                            }, {bro: null, dist: Infinity});
                            if (nearestBro.bro && nearestBro.dist < 200) {
                                nearestBro.bro.traits.add('wheeze');
                                AudioSystem.play('wheeze');
                            }
                        }
                        levelState.draggingBalloon = null;
                        levelState.holdTarget = null;
                        levelState.holdTimer = 0;
                        // Respawn balloon
                        setTimeout(() => {
                            const inactive = levelState.balloons.find(b => !b.active);
                            if (inactive && levelState.inhaled.length < BRO_COUNT) {
                                inactive.active = true;
                            }
                        }, 500);
                    }
                }
            }
        },

        level3: {
            name: 'RASPBERRY',
            instruction: 'Give each bro one raspberry. Watch the eyes.',
            hint: 'Raspberry → Mouth',
            narratorStart: 'The raspberry is small. Give one to each brother. The eyes will respond.',
            narratorIdle: 'Drag a raspberry to a mouth.',
            peacefulEnd: 'Vision expanded. Quietly.',

            init() {
                levelState = {
                    raspberries: [],
                    eaten: [],
                    draggingRaspberry: null,
                    growing: []
                };
                bros.forEach((b, i) => {
                    b.targetX = 120 + (i % 3) * 240;
                    b.targetY = PLAY_ZONE.y1 + 200 + Math.floor(i / 3) * 180;
                    b.bigEyes = false;
                    b.eyeSize = 1;
                });
                for (let i = 0; i < 9; i++) {
                    levelState.raspberries.push({
                        id: i,
                        x: 100 + (i % 3) * 260,
                        y: BOTTOM_UI_ZONE.y1 + 100 + Math.floor(i / 3) * 80,
                        eaten: false
                    });
                }
            },

            update(dt) {
                bros.forEach(b => b.update());

                // Growing animation
                levelState.growing.forEach((broId, idx) => {
                    const bro = bros[broId];
                    if (bro.eyeSize >= 3) {
                        levelState.growing.splice(idx, 1);
                    }
                });

                if (levelState.eaten.length >= BRO_COUNT && levelState.growing.length === 0) {
                    enterLevelTransition(this.peacefulEnd, STATES.LEVEL4);
                }
            },

            render(ctx) {
                ctx.fillStyle = '#DEB887';
                ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

                // Raspberries
                levelState.raspberries.forEach(rasp => {
                    if (!rasp.eaten) {
                        ctx.fillStyle = '#E30B5C';
                        for (let i = 0; i < 6; i++) {
                            ctx.beginPath();
                            ctx.arc(
                                rasp.x + Math.cos(i * Math.PI / 3) * 8,
                                rasp.y + Math.sin(i * Math.PI / 3) * 8,
                                6, 0, Math.PI * 2
                            );
                            ctx.fill();
                        }
                    }
                });

                // Dragging raspberry
                if (levelState.draggingRaspberry) {
                    const r = levelState.draggingRaspberry;
                    ctx.fillStyle = '#E30B5C';
                    for (let i = 0; i < 6; i++) {
                        ctx.beginPath();
                        ctx.arc(
                            r.x + Math.cos(i * Math.PI / 3) * 8,
                            r.y + Math.sin(i * Math.PI / 3) * 8,
                            6, 0, Math.PI * 2
                        );
                        ctx.fill();
                    }
                }

                // Bros
                bros.forEach(b => b.draw(ctx));

                // Progress
                ctx.fillStyle = 'black';
                ctx.font = 'bold 28px Comic Sans MS';
                ctx.strokeStyle = 'white';
                ctx.lineWidth = 5;
                ctx.strokeText(`Bros eaten: ${levelState.eaten.length}/9`, 30, TOP_UI_ZONE.y2 + 50);
                ctx.fillText(`Bros eaten: ${levelState.eaten.length}/9`, 30, TOP_UI_ZONE.y2 + 50);
            },

            handleInput(type, x, y) {
                if (type === 'down') {
                    levelState.raspberries.forEach(rasp => {
                        if (!rasp.eaten) {
                            const dx = x - rasp.x;
                            const dy = y - rasp.y;
                            if (Math.hypot(dx, dy) < 48) {
                                levelState.draggingRaspberry = rasp;
                                idleTimer = 0;
                            }
                        }
                    });
                } else if (type === 'move') {
                    if (levelState.draggingRaspberry) {
                        levelState.draggingRaspberry.x = x;
                        levelState.draggingRaspberry.y = y;
                    }
                } else if (type === 'up') {
                    if (levelState.draggingRaspberry) {
                        const rasp = levelState.draggingRaspberry;
                        // Check mouth snap
                        bros.forEach(b => {
                            const dx = rasp.x - b.x;
                            const dy = rasp.y - (b.y - 10);
                            if (Math.hypot(dx, dy) < 60 && !levelState.eaten.includes(b.id)) {
                                rasp.eaten = true;
                                levelState.eaten.push(b.id);
                                b.bigEyes = true;
                                levelState.growing.push(b.id);
                                AudioSystem.play('grow');
                                AudioSystem.play('pop');
                            }
                        });
                        levelState.draggingRaspberry = null;
                    }
                }
            }
        },

        level4: {
            name: 'MOUNTAIN CLIMB',
            instruction: 'Swipe left or right to steer. Dodge boulders. Hits are funny.',
            hint: 'Swipe ← →',
            narratorStart: 'Guide them left and right. The stones are teachers. Continue upward.',
            narratorIdle: 'Swipe left or right to dodge.',
            peacefulEnd: 'The summit was reached. Receive the silence.',

            init() {
                levelState = {
                    progress: 0,
                    boulders: [],
                    climbers: bros.map(b => ({id: b.id, offsetX: (Math.random() - 0.5) * 100, dead: false})),
                    swipeStartX: 0,
                    groupX: WORLD_WIDTH / 2
                };
                bros.forEach(b => {
                    b.stars = [];
                });
                AudioSystem.play('wind', {duration: 10});
            },

            update(dt) {
                levelState.progress += 0.5;

                // Spawn boulders
                if (Math.random() < 0.015 && levelState.progress < 800) {
                    levelState.boulders.push({
                        x: Math.random() > 0.5 ? -50 : WORLD_WIDTH + 50,
                        y: PLAY_ZONE.y1 - 50,
                        vx: (Math.random() > 0.5 ? 1 : -1) * (2 + Math.random() * 2),
                        vy: 4 + Math.random() * 2,
                        shadow: 36
                    });
                }

                // Update boulders
                levelState.boulders.forEach((boulder, idx) => {
                    boulder.x += boulder.vx;
                    boulder.y += boulder.vy;
                    boulder.shadow = Math.max(0, boulder.shadow - 1);

                    // Check collisions
                    levelState.climbers.forEach(climber => {
                        if (!climber.dead) {
                            const broX = levelState.groupX + climber.offsetX;
                            const broY = PLAY_ZONE.y1 + 400;
                            const dist = Math.hypot(boulder.x - broX, boulder.y - broY);
                            if (dist < 50) {
                                climber.dead = true;
                                const bro = bros[climber.id];
                                bro.stars = [
                                    {x: -20, y: -50, rotation: 0, life: 120},
                                    {x: 0, y: -60, rotation: 0.5, life: 120},
                                    {x: 20, y: -50, rotation: 1, life: 120}
                                ];
                                AudioSystem.play('bonk');
                                setTimeout(() => {
                                    climber.dead = false;
                                    bro.stars = [];
                                }, 2000);
                            }
                        }
                    });

                    if (boulder.y > WORLD_HEIGHT) {
                        levelState.boulders.splice(idx, 1);
                    }
                });

                bros.forEach(b => b.update());

                if (levelState.progress >= 800) {
                    enterLevelTransition(this.peacefulEnd, STATES.LEVEL5);
                }
            },

            render(ctx) {
                // Sky to mountain
                const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
                gradient.addColorStop(0, '#87CEEB');
                gradient.addColorStop(1, '#8B7355');
                ctx.fillStyle = gradient;
                ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

                // Mountain path illusion (scroll with progress)
                const scrollOffset = levelState.progress % 200;
                ctx.fillStyle = '#A0522D';
                for (let i = -1; i < 8; i++) {
                    ctx.fillRect(
                        WORLD_WIDTH * 0.25,
                        PLAY_ZONE.y1 + i * 200 - scrollOffset,
                        WORLD_WIDTH * 0.5,
                        180
                    );
                }

                // Snow near top
                if (levelState.progress > 600) {
                    ctx.fillStyle = 'white';
                    ctx.fillRect(0, PLAY_ZONE.y1, WORLD_WIDTH, 100);
                }

                // Boulders
                levelState.boulders.forEach(boulder => {
                    if (boulder.shadow > 0) {
                        ctx.fillStyle = 'rgba(0,0,0,0.3)';
                        ctx.beginPath();
                        ctx.ellipse(boulder.x, boulder.y + 40, 25, 10, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.fillStyle = '#696969';
                    ctx.beginPath();
                    ctx.arc(boulder.x, boulder.y, 30, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#505050';
                    ctx.beginPath();
                    ctx.arc(boulder.x - 8, boulder.y - 8, 8, 0, Math.PI * 2);
                    ctx.arc(boulder.x + 10, boulder.y + 5, 6, 0, Math.PI * 2);
                    ctx.fill();
                });

                // Climbers
                levelState.climbers.forEach(climber => {
                    const bro = bros[climber.id];
                    const oldX = bro.x;
                    const oldY = bro.y;
                    bro.x = levelState.groupX + climber.offsetX;
                    bro.y = PLAY_ZONE.y1 + 400;
                    bro.draw(ctx);
                    bro.x = oldX;
                    bro.y = oldY;
                });

                // Progress bar
                ctx.fillStyle = 'rgba(0,0,0,0.7)';
                ctx.fillRect(20, PLAY_ZONE.y1 + 50, 30, 400);
                ctx.fillStyle = '#FFD700';
                const progressHeight = (levelState.progress / 800) * 400;
                ctx.fillRect(20, PLAY_ZONE.y1 + 50 + 400 - progressHeight, 30, progressHeight);

                // Progress text
                ctx.fillStyle = 'black';
                ctx.font = 'bold 28px Comic Sans MS';
                ctx.strokeStyle = 'white';
                ctx.lineWidth = 5;
                ctx.strokeText(`Height: ${Math.floor(levelState.progress / 8)}m`, 80, TOP_UI_ZONE.y2 + 50);
                ctx.fillText(`Height: ${Math.floor(levelState.progress / 8)}m`, 80, TOP_UI_ZONE.y2 + 50);
            },

            handleInput(type, x, y) {
                if (type === 'down') {
                    levelState.swipeStartX = x;
                    idleTimer = 0;
                } else if (type === 'move') {
                    const dx = x - levelState.swipeStartX;
                    levelState.groupX = Math.max(150, Math.min(WORLD_WIDTH - 150, levelState.groupX + dx * 0.3));
                    levelState.swipeStartX = x;
                }
            }
        },

        level5: {
            name: 'GOLD SUIT RHYTHM',
            instruction: 'Swipe: Up=D, Right=A, Down=G. Repeat 5 times.',
            hint: '↑ D   → A   ↓ G',
            narratorStart: 'Gold has appeared. Play the pattern. D. A. G. Again.',
            narratorIdle: 'Swipe up for D.',
            peacefulEnd: 'Not perfect. Perfectly enough.',

            init() {
                levelState = {
                    pattern: ['D', 'A', 'G', 'D', 'A', 'G', 'D', 'A', 'G', 'D', 'A', 'G', 'D', 'A', 'G'],
                    currentIndex: 0,
                    swipeStart: null,
                    wearing: false
                };
                bros.forEach((b, i) => {
                    b.hasSuit = true;
                    b.targetX = 120 + (i % 3) * 240;
                    b.targetY = PLAY_ZONE.y1 + 400 + Math.floor(i / 3) * 120;
                });
            },

            update(dt) {
                bros.forEach(b => b.update());

                if (levelState.currentIndex >= 15) {
                    enterLevelTransition(this.peacefulEnd, STATES.ENDING);
                }
            },

            render(ctx) {
                ctx.fillStyle = '#1a1a1a';
                ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

                // Stage
                ctx.fillStyle = '#8B4513';
                ctx.fillRect(0, PLAY_ZONE.y1 + 600, WORLD_WIDTH, WORLD_HEIGHT);

                // Spotlights
                ctx.fillStyle = 'rgba(255, 255, 200, 0.3)';
                for (let i = 0; i < 3; i++) {
                    ctx.beginPath();
                    ctx.moveTo(WORLD_WIDTH * (0.25 + i * 0.25), PLAY_ZONE.y1);
                    ctx.lineTo(WORLD_WIDTH * (0.15 + i * 0.25), PLAY_ZONE.y1 + 500);
                    ctx.lineTo(WORLD_WIDTH * (0.35 + i * 0.25), PLAY_ZONE.y1 + 500);
                    ctx.fill();
                }

                // Bros
                bros.forEach(b => b.draw(ctx));

                // Chord display
                const currentChord = levelState.pattern[levelState.currentIndex] || 'DONE';
                ctx.fillStyle = 'white';
                ctx.strokeStyle = 'black';
                ctx.lineWidth = 3;
                ctx.font = 'bold 60px Comic Sans MS';
                ctx.strokeText(currentChord, WORLD_WIDTH / 2 - 30, TOP_UI_ZONE.y2 + 100);
                ctx.fillText(currentChord, WORLD_WIDTH / 2 - 30, TOP_UI_ZONE.y2 + 100);

                ctx.font = 'bold 32px Comic Sans MS';
                ctx.strokeText(`${levelState.currentIndex}/15`, WORLD_WIDTH / 2 - 40, TOP_UI_ZONE.y2 + 160);
                ctx.fillText(`${levelState.currentIndex}/15`, WORLD_WIDTH / 2 - 40, TOP_UI_ZONE.y2 + 160);

                // Swipe guide
                ctx.font = 'bold 24px Comic Sans MS';
                ctx.fillStyle = '#FFD700';
                ctx.fillText('↑ D', WORLD_WIDTH / 2 - 150, BOTTOM_UI_ZONE.y1 + 50);
                ctx.fillText('→ A', WORLD_WIDTH / 2 - 40, BOTTOM_UI_ZONE.y1 + 50);
                ctx.fillText('↓ G', WORLD_WIDTH / 2 + 80, BOTTOM_UI_ZONE.y1 + 50);
            },

            handleInput(type, x, y) {
                if (type === 'down') {
                    levelState.swipeStart = {x, y};
                    idleTimer = 0;
                } else if (type === 'up' && levelState.swipeStart) {
                    const dx = x - levelState.swipeStart.x;
                    const dy = y - levelState.swipeStart.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 50) {
                        let chord = null;
                        const angle = Math.atan2(dy, dx);
                        if (Math.abs(angle) < Math.PI / 4) {
                            chord = 'A'; // Right
                        } else if (Math.abs(angle) > 3 * Math.PI / 4) {
                            chord = null; // Left (wrong)
                        } else if (angle < 0) {
                            chord = 'D'; // Up
                        } else {
                            chord = 'G'; // Down
                        }

                        const expected = levelState.pattern[levelState.currentIndex];
                        if (chord === expected) {
                            AudioSystem.play('chord', {chord});
                            levelState.currentIndex++;
                        } else {
                            AudioSystem.play('plunk');
                            // Forgiving: still advance
                            levelState.currentIndex++;
                        }

                        // Wheeze callback
                        bros.forEach(b => {
                            if (b.traits.has('wheeze') && Math.random() < 0.1) {
                                setTimeout(() => AudioSystem.play('wheeze'), 200);
                            }
                        });
                    }
                    levelState.swipeStart = null;
                }
            }
        }
    };

    // ===== LEVEL TRANSITION =====
    function enterLevelTransition(endLine, nextState) {
        currentState = STATES.LEVEL_TRANSITION;
        transitionEndLine = endLine;
        transitionTimer = 0;
        showSubtitle(endLine);
        AudioSystem.speak(endLine);
        AudioSystem.play('wind', {duration: 2});
        setTimeout(() => {
            currentState = nextState;
            if (nextState === STATES.ENDING) {
                startEnding();
            } else {
                const levelKey = 'level' + nextState.slice(-1);
                LevelManager[levelKey].init();
                showLevelInstructions(LevelManager[levelKey]);
            }
        }, 3000);
    }

    function updateLevelTransition() {
        transitionTimer++;
        // Peaceful fade/glow effect
        const alpha = Math.sin(transitionTimer * 0.05) * 0.3 + 0.7;
        ctx.fillStyle = `rgba(255, 215, 0, ${alpha * 0.2})`;
        ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    // ===== ENDING =====
    function startEnding() {
        ui.endingScreen.classList.remove('hidden');
        const msg = ui.endingScreen.querySelector('#endingMessage');
        msg.innerHTML = `
            <div style="animation: messageFloat 20s ease-in-out;">
                <div style="font-size: 40px; margin-bottom: 30px;">✨ NIRVANA ACHIEVED ✨</div>
                <div style="font-size: 28px; line-height: 1.8;">
                    Release the tiny obsession.<br>
                    Do not cling to the small symbol.<br>
                    Do not chase the tiny "pen" idea.<br>
                    <br>
                    Float anyway.
                </div>
            </div>
        `;

        // Heavenly animation
        const canvas2 = document.createElement('canvas');
        canvas2.width = WORLD_WIDTH;
        canvas2.height = WORLD_HEIGHT;
        canvas2.style.position = 'absolute';
        canvas2.style.top = '0';
        canvas2.style.left = '0';
        canvas2.style.width = '100%';
        canvas2.style.height = '100%';
        canvas2.style.pointerEvents = 'none';
        ui.endingScreen.appendChild(canvas2);
        const ctx2 = canvas2.getContext('2d');

        let frame = 0;
        const floatingBros = bros.map((b, i) => ({
            x: 120 + (i % 3) * 240,
            y: WORLD_HEIGHT,
            targetY: -100,
            bro: b
        }));

        AudioSystem.play('heavenly');
        const interval = setInterval(() => {
            frame++;
            ctx2.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

            // Clouds
            for (let i = 0; i < 10; i++) {
                ctx2.fillStyle = 'rgba(255, 255, 255, 0.7)';
                const x = (i * 150 + frame * 2) % (WORLD_WIDTH + 200);
                const y = 100 + Math.sin(i) * 50;
                ctx2.beginPath();
                ctx2.arc(x, y, 40, 0, Math.PI * 2);
                ctx2.arc(x + 30, y, 50, 0, Math.PI * 2);
                ctx2.arc(x + 60, y, 40, 0, Math.PI * 2);
                ctx2.fill();
            }

            // Floating bros
            floatingBros.forEach((fb, i) => {
                fb.y = Math.max(fb.targetY, fb.y - 2);
                const wobble = Math.sin(frame * 0.05 + i) * 10;
                const oldX = fb.bro.x, oldY = fb.bro.y;
                fb.bro.x = fb.x;
                fb.bro.y = fb.y + wobble;
                fb.bro.hasSuit = true;
                fb.bro.draw(ctx2);
                // Halo
                ctx2.strokeStyle = '#FFD700';
                ctx2.lineWidth = 3;
                ctx2.beginPath();
                ctx2.arc(fb.x, fb.y + wobble - 40, 30, 0, Math.PI * 2);
                ctx2.stroke();
                fb.bro.x = oldX;
                fb.bro.y = oldY;
            });

            if (frame >= 1200) {
                clearInterval(interval);
            }
        }, 1000 / 60);

        setTimeout(() => {
            ui.playAgain.classList.remove('hidden');
        }, 19000);
    }

    // ===== UI FUNCTIONS =====
    function showLevelInstructions(level) {
        ui.instructionCard.textContent = level.instruction;
        ui.instructionCard.classList.remove('hidden');
        ui.subtitleBar.textContent = level.narratorStart;
        ui.subtitleBar.classList.remove('hidden');
        AudioSystem.speak(level.narratorStart);

        setTimeout(() => {
            ui.instructionCard.classList.add('hidden');
            ui.hintBar.textContent = level.hint;
            ui.hintBar.classList.remove('hidden');
        }, 2000);
    }

    function showSubtitle(text) {
        ui.subtitleBar.textContent = text;
        ui.subtitleBar.classList.remove('hidden');
    }

    function showIdleHint(level) {
        ui.hintArrows.textContent = '👇';
        ui.hintArrows.classList.remove('hidden');
        AudioSystem.speak(level.narratorIdle);
        setTimeout(() => {
            ui.hintArrows.classList.add('hidden');
        }, 3000);
    }

    // ===== INPUT HANDLING =====
    function setupInput() {
        const getCanvasCoords = (clientX, clientY) => {
            const rect = canvas.getBoundingClientRect();
            const x = (clientX - rect.left - offsetX) / scale;
            const y = (clientY - rect.top - offsetY) / scale;
            return {x, y};
        };

        canvas.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            if (!gameStarted) {
                gameStarted = true;
                AudioSystem.init();
                AudioSystem.resume();
            }
            const {x, y} = getCanvasCoords(e.clientX, e.clientY);
            handleLevelInput('down', x, y);
        });

        canvas.addEventListener('pointermove', (e) => {
            e.preventDefault();
            const {x, y} = getCanvasCoords(e.clientX, e.clientY);
            handleLevelInput('move', x, y);
        });

        canvas.addEventListener('pointerup', (e) => {
            e.preventDefault();
            const {x, y} = getCanvasCoords(e.clientX, e.clientY);
            handleLevelInput('up', x, y);
        });

        ui.audioToggle.addEventListener('click', () => {
            audioEnabled = !audioEnabled;
            ui.audioToggle.classList.toggle('muted');
            ui.audioToggle.textContent = audioEnabled ? '🔊' : '🔇';
        });

        ui.dismissBanner.addEventListener('click', () => {
            ui.orientationBanner.classList.add('hidden');
        });

        ui.playAgain.addEventListener('click', () => {
            location.reload();
        });
    }

    function handleLevelInput(type, x, y) {
        idleTimer = 0;
        const levelKey = 'level' + currentState.slice(-1);
        if (LevelManager[levelKey]) {
            LevelManager[levelKey].handleInput(type, x, y);
        }
    }

    // ===== ORIENTATION CHECK =====
    function checkOrientation() {
        const isPortrait = window.innerHeight > window.innerWidth;
        if (!isPortrait) {
            ui.orientationBanner.classList.remove('hidden');
        }
    }

    // ===== CANVAS SCALING =====
    function resizeCanvas() {
        const containerWidth = window.innerWidth;
        const containerHeight = window.innerHeight;
        const worldAspect = WORLD_WIDTH / WORLD_HEIGHT;
        const containerAspect = containerWidth / containerHeight;

        if (containerAspect > worldAspect) {
            // Container is wider
            canvas.height = containerHeight;
            canvas.width = containerHeight * worldAspect;
            scale = containerHeight / WORLD_HEIGHT;
        } else {
            // Container is taller
            canvas.width = containerWidth;
            canvas.height = containerWidth / worldAspect;
            scale = containerWidth / WORLD_WIDTH;
        }

        offsetX = (containerWidth - canvas.width) / 2;
        offsetY = (containerHeight - canvas.height) / 2;
        canvas.style.marginLeft = offsetX + 'px';
        canvas.style.marginTop = offsetY + 'px';

        // Redraw
        if (ctx) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.scale(scale, scale);
        }
    }

    // ===== GAME LOOP =====
    function gameLoop() {
        ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

        if (currentState === STATES.LEVEL_TRANSITION) {
            updateLevelTransition();
        } else if (currentState !== STATES.BOOT && currentState !== STATES.ENDING) {
            const levelKey = 'level' + currentState.slice(-1);
            const level = LevelManager[levelKey];
            if (level) {
                level.update(1/60);
                level.render(ctx);

                // Idle timer
                idleTimer++;
                if (idleTimer === IDLE_THRESHOLD) {
                    showIdleHint(level);
                }
            }
        }

        requestAnimationFrame(gameLoop);
    }

    // ===== INITIALIZATION =====
    function init() {
        canvas = document.getElementById('gameCanvas');
        ctx = canvas.getContext('2d');

        // Get UI elements
        ui.instructionCard = document.getElementById('instructionCard');
        ui.hintBar = document.getElementById('hintBar');
        ui.subtitleBar = document.getElementById('subtitleBar');
        ui.audioToggle = document.getElementById('audioToggle');
        ui.hintArrows = document.getElementById('hintArrows');
        ui.orientationBanner = document.getElementById('orientationBanner');
        ui.dismissBanner = document.getElementById('dismissBanner');
        ui.endingScreen = document.getElementById('endingScreen');
        ui.playAgain = document.getElementById('playAgain');

        // Initialize bros
        for (let i = 0; i < BRO_COUNT; i++) {
            bros.push(new Bro(i));
        }

        // Setup
        resizeCanvas();
        window.addEventListener('resize', () => {
            resizeCanvas();
            checkOrientation();
        });
        checkOrientation();

        setupInput();

        // Start game
        currentState = STATES.LEVEL1;
        LevelManager.level1.init();
        showLevelInstructions(LevelManager.level1);

        gameLoop();
    }

    // Start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();