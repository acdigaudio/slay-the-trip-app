  function getComplement(rgbStr) {
      if (!rgbStr) return 'rgb(128,128,128)';
      let match = rgbStr.match(/rgb\((\d+),(\d+),(\d+)\)/);
      if (match) {
          let r = 255 - parseInt(match[1]);
          let g = 255 - parseInt(match[2]);
          let b = 255 - parseInt(match[3]);
          return `rgb(${r},${g},${b})`;
      }
      return rgbStr;
  }

  function getDrawStyle() {
      const v = parseInt(drawSettings.value); 
      let baseColor = drawSettings.color;
      
      if (!state.unlockedGallery.includes('Color') && state.prestigeCount === 0) baseColor = null;
      if (!state.unlockedGallery.includes('Value') && state.prestigeCount === 0) {
          return baseColor || '#292524';
      }

      let r = v, g = v, b = v;

      if (baseColor) {
          r = parseInt(baseColor.slice(1,3), 16); 
          g = parseInt(baseColor.slice(3,5), 16); 
          b = parseInt(baseColor.slice(5,7), 16);
          let isMonochrome = (baseColor === '#1c1917' || baseColor === '#ffffff');
          
          if (v < 128) { 
              let factor = v / 128; 
              if (!isMonochrome) factor = 0.2 + (factor * 0.8); 
              r = Math.floor(r * factor); 
              g = Math.floor(g * factor); 
              b = Math.floor(b * factor); 
          } else { 
              let factor = (v - 128) / 127; 
              if (!isMonochrome) factor = factor * 0.8; 
              r = Math.floor(r + (255 - r) * factor); 
              g = Math.floor(g + (255 - g) * factor); 
              b = Math.floor(b + (255 - b) * factor); 
          }
      }

      if (drawSettings.movement === 'impressionism') {
          if (r < 40 && g < 40 && b < 40) {
              b = Math.min(255, b + 60);
              r = Math.min(255, r + 20);
          }
      }

      return `rgb(${r},${g},${b})`;
  }

function executeDraw(ctx, x, y, prevX, prevY) {

      if (drawSettings.tool === 'Signature' && !drawSettings.isEraser) {
          drawSignatureStroke(ctx, x, y, prevX, prevY);
          return;
      }

      let drawX = x;
      let drawY = y;

      if (drawSettings.modifiers.pattern) {
          drawX = Math.floor(drawX / 40) * 40 + 20;
          drawY = Math.floor(drawY / 40) * 40 + 20;
      }
      if (drawSettings.modifiers.rhythm) {
          drawY = drawY + Math.sin(drawX * 0.05) * 40;
      }

      let s = 20;
      if (drawSettings.modifiers.proportion) {
          s = parseFloat(drawSettings.modifiers.proportionVal);
      } else if (drawSettings.modifiers.rhythm) {
          s = 20 + Math.sin(drawX * 0.1) * 15 + 5; 
      } else {
          s = Math.random() * 20 + 15;
      }

      let randomShapeRot = Math.random() * Math.PI / 2;
      let randomLineStartX = Math.random() * 400;
      let randomLineStartY = Math.random() * 400;

      const doDraw = (finalX, finalY, alphaMod = 1.0, scaleMod = 1.0) => {
          
          const drawShape = (ctx, style, isBg) => {
              ctx.save();
              
              if (drawSettings.isEraser) {
                  ctx.globalCompositeOperation = 'destination-out';
                  ctx.beginPath(); ctx.arc(finalX, finalY, s, 0, Math.PI*2); ctx.fill();
                  ctx.restore(); return;
              }

              let alpha = 1.0;
              alpha *= alphaMod; 
              ctx.globalAlpha = isBg ? alpha * 0.5 : alpha;

              let currentFill = style;
              let currentStroke = style;

              // Emphasis Shadow & Outline Modification
              if (drawSettings.modifiers.emphasis && !isBg && !drawSettings.isEraser) {
                  ctx.shadowColor = 'rgba(0,0,0,0.6)';
                  ctx.shadowBlur = 8;
                  ctx.shadowOffsetX = 3;
                  ctx.shadowOffsetY = 3;
                  currentStroke = '#1c1917'; // Thick black outline
              } else {
                  ctx.shadowColor = 'transparent';
                  ctx.shadowBlur = 0;
                  ctx.shadowOffsetX = 0;
                  ctx.shadowOffsetY = 0;
              }

              ctx.fillStyle = currentFill; 
              ctx.strokeStyle = currentStroke;

              ctx.translate(finalX, finalY);

              if (drawSettings.modifiers.movement) {
                  ctx.rotate(parseFloat(drawSettings.modifiers.movementVal) * Math.PI / 180);
              } else if (drawSettings.tool === 'Shape') {
                  ctx.rotate(randomShapeRot);
              }

              let localTool = drawSettings.tool;
              let localShape = drawSettings.shape;
              let size = (isBg ? s * 1.5 : s) * scaleMod;

              if (!drawSettings.isEraser && drawSettings.movement) {
                  if (drawSettings.movement === 'expressionism') {
                      ctx.scale(1, Math.random() * 4 + 1.5);
                      ctx.rotate(Math.random() * 0.8 - 0.4);
                  } else if (drawSettings.movement === 'cubism') {
                      let snappedRot = Math.floor(Math.random() * 8) * (Math.PI / 4);
                      ctx.rotate(snappedRot);
                      localTool = 'Shape'; 
                      if (localShape === 'circle') localShape = 'square'; 
                  } else if (drawSettings.movement === 'surrealism') {
                      ctx.shadowBlur = 15;
                      ctx.shadowColor = style;
                      ctx.scale(Math.random() * 0.6 + 0.7, Math.random() * 0.6 + 0.7);
                  } else if (drawSettings.movement === 'popart') {
                      ctx.shadowOffsetX = isBg ? 0 : 4;
                      ctx.shadowOffsetY = isBg ? 0 : 4;
                      ctx.shadowColor = '#1c1917'; 
                      ctx.shadowBlur = 0;
                      if (!isBg) ctx.strokeStyle = '#1c1917'; 
                      ctx.lineWidth = isBg ? 5 : 2;
                  } else if (drawSettings.movement === 'postmodernism') {
                      if (Math.random() > 0.6) {
                          ctx.clearRect(-size, -size, size*2, size*2);
                          ctx.restore();
                          return;
                      }
                      if (Math.random() > 0.7) {
                          ctx.fillStyle = style;
                          ctx.font = `bold ${Math.floor(size)}px monospace`;
                          ctx.fillText('ART?', -size/2, size/4);
                          ctx.restore();
                          return;
                      }
                  }
              }


              if (localTool === 'Dot') {
                  ctx.beginPath(); ctx.arc(0, 0, size/2, 0, 2*Math.PI); ctx.fill();
                  if ((drawSettings.movement === 'popart' || drawSettings.modifiers.emphasis) && !isBg) {
                      if(drawSettings.modifiers.emphasis) ctx.lineWidth = 2;
                      ctx.stroke();
                  }
              } else if (localTool === 'Line') {
                  if (drawSettings.modifiers.emphasis && !isBg) {
                      ctx.beginPath(); ctx.moveTo(randomLineStartX - finalX, randomLineStartY - finalY); ctx.lineTo(0, 0); 
                      ctx.lineWidth = (isBg ? size * 0.5 : size * 0.25) + 4; 
                      ctx.strokeStyle = '#1c1917';
                      ctx.stroke();
                  }
                  ctx.beginPath(); ctx.moveTo(randomLineStartX - finalX, randomLineStartY - finalY); ctx.lineTo(0, 0); 
                  ctx.lineWidth = isBg ? size * 0.5 : size * 0.25; 
                  ctx.strokeStyle = style; 
                  ctx.stroke();
              } else if (localTool === 'Shape') {
                  ctx.lineWidth = isBg ? 8 : 4;
                  if (drawSettings.movement === 'popart') ctx.lineWidth = isBg ? 8 : 2;
                  if (drawSettings.modifiers.emphasis && !isBg) ctx.lineWidth = 3;
                  
                  if (localShape === 'circle') { 
                      ctx.beginPath(); ctx.arc(0,0,size/2,0,Math.PI*2); 
                      if ((drawSettings.movement === 'popart' || drawSettings.modifiers.emphasis) && !isBg) { ctx.fillStyle = style; ctx.fill(); }
                      ctx.stroke(); 
                  } else if (localShape === 'square') { 
                      if ((drawSettings.movement === 'popart' || drawSettings.modifiers.emphasis) && !isBg) { ctx.fillStyle = style; ctx.fillRect(-size/2, -size/2, size, size); }
                      ctx.strokeRect(-size/2, -size/2, size, size); 
                  } else if (localShape === 'triangle') { 
                      ctx.beginPath(); ctx.moveTo(0, -size/2); ctx.lineTo(size/2, size/2); ctx.lineTo(-size/2, size/2); ctx.closePath(); 
                      if ((drawSettings.movement === 'popart' || drawSettings.modifiers.emphasis) && !isBg) { ctx.fillStyle = style; ctx.fill(); }
                      ctx.stroke(); 
                  }
              } else if (localTool === 'Form') {
                  ctx.lineWidth = isBg ? 3 : 1.5;
                  if (drawSettings.modifiers.emphasis && !isBg) ctx.lineWidth = 2;
                  if (drawSettings.form === 'cube') {
                      ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(size, -size*0.5); ctx.lineTo(size, size*0.5); ctx.lineTo(0, size); ctx.closePath(); ctx.globalAlpha = isBg ? alpha*0.3 : alpha*0.5; ctx.fill(); ctx.globalAlpha = isBg ? alpha*0.5 : alpha*1.0; ctx.stroke();
                      ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(-size, -size*0.5); ctx.lineTo(-size, size*0.5); ctx.lineTo(0, size); ctx.closePath(); ctx.globalAlpha = isBg ? alpha*0.4 : alpha*0.7; ctx.fill(); ctx.globalAlpha = isBg ? alpha*0.5 : alpha*1.0; ctx.stroke();
                      ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(size, -size*0.5); ctx.lineTo(0, -size); ctx.lineTo(-size, -size*0.5); ctx.closePath(); ctx.globalAlpha = isBg ? alpha*0.2 : alpha*0.3; ctx.fill(); ctx.globalAlpha = isBg ? alpha*0.5 : alpha*1.0; ctx.stroke();
                  } else if (drawSettings.form === 'sphere') {
                      let grad = ctx.createRadialGradient(-size/4, -size/4, size/8, 0, 0, size);
                      grad.addColorStop(0, "white"); grad.addColorStop(1, style);
                      ctx.beginPath(); ctx.arc(0,0,size,0,Math.PI*2); ctx.fillStyle = grad; ctx.fill();
                      if(drawSettings.modifiers.emphasis && !isBg) ctx.stroke();
                  } else if (drawSettings.form === 'pyramid') {
                      ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(-size*0.8, size*0.5); ctx.lineTo(0, size*0.8); ctx.closePath(); ctx.globalAlpha = isBg ? alpha*0.4 : alpha*0.8; ctx.fill(); ctx.globalAlpha = isBg ? alpha*0.5 : alpha*1.0; ctx.stroke();
                      ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size*0.8, size*0.5); ctx.lineTo(0, size*0.8); ctx.closePath(); ctx.globalAlpha = isBg ? alpha*0.2 : alpha*0.4; ctx.fill(); ctx.globalAlpha = isBg ? alpha*0.5 : alpha*1.0; ctx.stroke();
                  }
              } else if (localTool === 'Texture') {
                  if (isBg) {
                      ctx.beginPath(); ctx.arc(0,0,size,0,Math.PI*2); ctx.fill();
                  } else {
                      if (drawSettings.texture === 'sponge') {
                          if (drawSettings.modifiers.emphasis) ctx.fillStyle = '#1c1917';
                          for(let i=0; i<15; i++) { ctx.beginPath(); ctx.arc((Math.random()*size*2 - size), (Math.random()*size*2 - size), Math.random()*4+1, 0, Math.PI*2); ctx.globalAlpha = alpha*0.4; ctx.fill(); }
                      } else if (drawSettings.texture === 'dandelion') {
                          for(let i=0; i<8; i++) {
                              ctx.beginPath(); let ox = (Math.random()*size*3 - size*1.5); let oy = (Math.random()*size*3 - size*1.5);
                              ctx.moveTo(0, 0); ctx.lineTo(ox, oy); ctx.lineWidth = Math.random()*3; ctx.stroke();
                              ctx.beginPath(); ctx.arc(ox, oy, Math.random()*3, 0, Math.PI*2); ctx.fill();
                          }
                      } else if (drawSettings.texture === 'crosshatch') {
                          ctx.lineWidth = 1;
                          if (drawSettings.modifiers.emphasis) { ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 2; }
                          for(let i=-size; i<=size; i+=5) {
                              ctx.beginPath(); ctx.moveTo(-size, i); ctx.lineTo(size, i); ctx.stroke();
                              ctx.beginPath(); ctx.moveTo(i, -size); ctx.lineTo(i, size); ctx.stroke();
                          }
                      }
                  }
              }
              ctx.restore();
          };

          const mainStyle = getDrawStyle();
          if (drawSettings.modifiers.contrast && !drawSettings.isEraser) {
              const compStyle = getComplement(mainStyle);
              drawShape(ctx, compStyle, true); 
          }
          drawShape(ctx, mainStyle, false); 
      };

      let coordinatesToDraw = [{ x: drawX, y: drawY }];

      if (drawSettings.modifiers.unity) {
          let cx = 200, cy = 200;
          let dx = drawX - cx, dy = drawY - cy;
          coordinatesToDraw = [
              {x: cx + dx, y: cy + dy}, {x: cx - dx, y: cy + dy},
              {x: cx + dx, y: cy - dy}, {x: cx - dx, y: cy - dy},
              {x: cx + dy, y: cy + dx}, {x: cx - dy, y: cy + dx},
              {x: cx + dy, y: cy - dx}, {x: cx - dy, y: cy - dx}
          ];
      } else if (drawSettings.modifiers.balance) {
          coordinatesToDraw.push({ x: 400 - drawX, y: drawY });
      }

      let finalPasses = [];
      coordinatesToDraw.forEach(coord => {
          if (drawSettings.movement === 'impressionism' && !drawSettings.isEraser) {
              for(let i=0; i<5; i++) {
                  finalPasses.push({
                      x: coord.x + (Math.random() * 30 - 15),
                      y: coord.y + (Math.random() * 30 - 15),
                      alphaMod: 0.4,
                      scaleMod: 0.6
                  });
              }
          } else {
              finalPasses.push({ x: coord.x, y: coord.y, alphaMod: 1.0, scaleMod: 1.0 });
          }
      });

      finalPasses.forEach(pass => {
          doDraw(pass.x, pass.y, pass.alphaMod, pass.scaleMod);
      });
  }

function drawSignatureStroke(ctx, x, y, prevX, prevY) {
      const strokeColor = getDrawStyle();
      const hasPrev = (prevX !== undefined && prevX !== null && prevY !== undefined && prevY !== null);

      let penWidth = 6;
      if (drawSettings.modifiers.proportion) {
          penWidth = Math.max(2, parseFloat(drawSettings.modifiers.proportionVal) * 0.3);
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = penWidth;
      ctx.strokeStyle = strokeColor;
      ctx.shadowBlur = 12;
      ctx.shadowColor = '#fbbf24';
      ctx.beginPath();
      if (hasPrev) {
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, y);
      } else {
          ctx.moveTo(x, y);
          ctx.lineTo(x + 0.1, y + 0.1); // renders as a dot on first touch
      }
      ctx.stroke();
      ctx.restore();
  }
