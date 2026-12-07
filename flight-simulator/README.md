# Alpine Flight

A local flight simulator in Cloudrest Valley, with a Cessna 150-inspired aerodynamic model. Fly between Cloudrest and Ridgeview (about 5.2 km northeast), land, taxi to parking, and take off again without resetting. Scenic gates are optional.

Open `index.html` directly, or run `npm start` and open http://127.0.0.1:8091. Three.js, the engine recording, and the crash sound are included locally.

Chase and Pilot views show a separate live six-pack: airspeed with white/green/yellow arcs and red line, artificial horizon, MSL altimeter, turn coordinator with slip/skid ball, heading card with 5-degree ticks, and VSI in feet per minute (positive for climb). The cockpit dashboard is unchanged. The altimeter's round pressure knob accepts mouse-wheel or arrow-key adjustment; minus/plus buttons also change it by 0.01 inHg, and clicking the knob restores 29.92. The simulated atmosphere uses standard sea-level pressure, so 29.92 gives true MSL altitude. Changing this setting changes the altimeter indication, not aircraft height. Pressure settings persist across camera changes and restarts in the current session.

Airspeed markings use the [Cessna 150M POH figure 2-2](https://www.jetexe.com/wp-content/uploads/2024/02/CESSNA_150_POH.pdf): white 42–85, green 47–107, yellow 107–141, red 141 KIAS. They are reference markings; the estimated aerodynamic model's actual stall behavior still depends on angle of attack, loading, and configuration. The turn ball uses lateral specific force; the coordinator combines yaw/heading rate with roll response. Instrument conventions follow the [FAA Instrument Flying Handbook](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/FAA-H-8083-15B.pdf).

The six external-view dials form one horizontal row at the bottom center, with a vertical throttle slider integrated at the far right of the instrument panel. Narrow screens can scroll the instrument row sideways. Chase framing keeps the aircraft above the controls. The wheel housings cover the upper tires; lower tread remains visible for contact with the runway.

## Controls

- **W / S:** increase/decrease throttle; W also starts the flight.
- **Down / Up:** pull/push the elevator. Both elevator halves visibly move together, including elevator trim.
- **Left / Right:** ailerons; one rises while the other drops. Differential travel uses more up than down deflection. On the ground these keys also steer the nose wheel.
- **E / R:** left/right rudder, with visible rudder motion. Also steers the nose wheel on the ground. Use rudder to coordinate turns and counter left-turning tendencies at high power.
- `0` trims the nose down and `P` trims it up. RPM and trim are shown beneath the power slider.
- **T / G:** raise/lower flaps through **0, -15, -30, -40 degrees**. The Flaps button cycles the same settings. Inboard flaps are separate from the outboard ailerons.
- **B or Space:** wheel brakes. Use low power and follow yellow taxi lines to the apron. Wheel brakes do not add aerodynamic drag in flight.
- **Mouse drag:** orbit above or underneath the aircraft in chase view; look around in pilot view. Scroll changes chase-camera distance. Double-click resets the view; terrain prevents the camera passing underground.
- **C:** cycle chase, unobstructed pilot, and cockpit views. Cockpit view sits inside the existing aircraft, showing its windshield posts, cowling, wing, and struts through tinted glass. The existing fuselage skin forms solid interior walls, floor, and nose, with openings matching the windows. Drag to look around. Both seated views follow the aircraft through rolls and inverted flight.
- **H:** guidance on/off. **N:** switch destination; the destination button beneath the chart does the same.
- **Valley chart:** scroll to zoom or use the + and − buttons. Drag the chart to pan, or drag its heading to move the panel.
- **Backslash:** toggle fullscreen scenery view. Press it again to restore the flight instruments and previous camera.
- **Esc:** pause/resume. **Shift+R:** restart at Cloudrest.
- Touch controls include elevator, aileron/nose-wheel steering, separate rudder buttons, brakes, and the power slider.

The cockpit dashboard takes its layout from the supplied Cessna panel reference: charcoal metal, a padded brow, round flight instruments, a central GPS/radio stack, switch rows, engine controls, and twin yokes. Airspeed, attitude, altitude (feet above sea level), heading, vertical speed, turn rate, RPM, power, and flap indicators follow the simulator state; both yokes follow aileron/elevator deflection. The GPS is a simplified local display, radio digits and switches are decorative, and the oil-pressure indication is illustrative. The panel is physical 3D geometry attached to the aircraft, visible in cockpit view; mouse look still works. The duplicate metric/map overlays give way to the dashboard while the throttle slider remains available.

**Spring-centered** is the default in the Flight keys panel. Tap an arrow or E/R for a small correction, or hold it to build more deflection. On release, the control eases back to center while elevator trim stays in effect. The controls move the surfaces, so centering the ailerons leaves the airplane free to keep banking. Press **X** to center the stick and rudder without changing trim. Tap `0` or `P` for a 0.25-degree trim adjustment or hold either key to keep adjusting after a short delay. Throttle and flaps retain their settings and the brakes apply only while held.

Select **Sticky** in the Flight keys panel to keep control positions after release. Use an opposing key to move the control back gradually, or press both opposing keys to center that axis. In this mode, **Up + Down** also clears pitch trim. The control mode applies to arrow keys, E/R, and on-screen flight buttons, and is remembered when local storage is available.

Controls command control-surface deflections, not pitch/bank angle targets. Static stability, damping, and trim determine the subsequent attitude. There are no imposed in-flight pitch or bank angle stops. A steep pull-up can exceed critical angle of attack even at high speed.

The audible stall horn activates within 3 degrees of the lift curve critical angle of attack, follows flap configuration, and clears beyond 4 degrees of margin. It respects Sound Off and pause; the on-screen stall alerts have been removed.

## Aerodynamic model

The flight state has independent world velocity, body angular rates, and a normalized body-to-world quaternion. Aerodynamic and propulsive forces are transformed into world coordinates and integrated with gravity. Body moments use the rigid-body Euler equations, including cross-axis inertia coupling. Rotation uses quaternion increments, avoiding Euler-angle singularities. Integration substeps are at most 1/120 second; displayed Euler angles are readouts, not the state integrator.

| Baseline | Value |
| --- | --- |
| Gross mass | 725.75 kg / 1,600 lb |
| Wing area | 14.8645 m² / 160 ft² |
| Span | 10.1803 m / 33.4 ft |
| Mean chord | 1.4783 m / 4.85 ft |
| Roll / pitch / yaw inertia | 950 / 1,350 / 2,000 slug·ft², converted to kg·m² |
| Lift slope / zero-lift AoA | 5.0 per radian / -2.5 degrees clean |
| Nominal maximum lift | 1.5 clean / 2.0 at 40-degree flap |
| Clean drag coefficient / Oswald efficiency | 0.034 / 0.75 |
| Engine / propeller | 100 hp O-200-inspired power model / 69-inch fixed-pitch prop |

The supplied parameter ranges form the baseline. These are engineering estimates rather than a measured aerodynamic data set. The rounded lift curve reaches about 1.45 clean and 1.93 with full flaps; clean peak lift occurs near 15 degrees AoA. The transition to separated flow is spread over about 2.8 degrees, followed by reduced lift and substantially increased drag. Aileron and tail effectiveness decrease with separation; sideslip and yaw can generate asymmetric wing-drop moments.

Drag includes parasitic, induced, flap, sideslip, and post-stall terms. Induced drag uses `CL² / (pi * AR * e)` with `AR = span² / area`. Ground effect multiplies the induced term by `(16h/b)² / (1 + (16h/b)²)`; a representative 1.6 m wing-height offset is added to wheel-clearance altitude. Flaps shift the lift curve, increase drag, and add a nose-up moment.

Negative pitch stiffness and pitch-rate damping, high-wing/dihedral roll stability, roll/yaw damping, weathercock stability, and adverse aileron yaw are modeled with dimensionless stability derivatives. The derivative values in `aerodynamics.js` are estimates chosen to give light-trainer response. The default atmosphere is ISA with no wind; `model.setWind(x,y,z)` supplies a world wind/gust for development tests.

Engine power falls with density. RPM responds to throttle and airspeed with engine lag. Propeller efficiency depends on advance ratio, with thrust limited by both available power and a static-thrust curve. Sea-level full-power static thrust is about 1,720 N / 387 lbf. Propeller torque, P-factor, and slipstream produce left-turning tendencies. The propeller map is an approximation, not measured McCauley propeller data.

Ground contacts, nose-wheel steering, collision geometry, and the visual airframe remain simplified. The model has no calibrated structural-failure or fully developed spin envelope. No flight-test validation is claimed.

### Reference checks

- The [FAA Airplane Flying Handbook, chapter 5](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/06_afh_ch5.pdf) supports angle of attack as the stall criterion and discusses uncoordinated stall behavior.
- The [New Zealand CAA Cessna 150/152 type acceptance report](https://www.aviation.govt.nz/assets/aircraft/type-acceptance-reports/Cessna-150-152-series.pdf) identifies the 1,600 lb later C150 variants and O-200-A engine. The [FAA AC 36-2C table](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_36-2C.pdf) also lists a 1,600 lb F150L with a 100 hp O-200-A.
- [NASA's nonlinear aircraft-model equations](https://ntrs.nasa.gov/api/citations/19800005879/downloads/19800005879.pdf) provide the rigid-body force/moment modeling framework. They do not provide the C150 derivative estimates used here.

## Aircraft, scenery, and sound

The player's aircraft follows the supplied three-view drawing and silver/red paint reference: polished metal, red stripes and spinner, dark green glazing, short white landing-gear legs, panel seams, and rivets in the supplied metal image. Separate 3D rivet heads have been removed. The selector below scenery switches the flown aircraft between silver/red and classic cream/teal/orange (Green Cessna), without resetting the flight. Parked aircraft at both airports use the opposite livery. The draggable map initially appears on the lower left.

Both airports have runway markings, apron access and parking bays. The valley has clear skies. The timber bridge has separate collision volumes for the deck, railings, and pillars, allowing flight through the open gaps underneath.

Sound turns on when starting a flight unless the user has explicitly chosen mute. Both Cessna liveries loop `cessna_flight.mp3`, at the recorded tempo and pitch at 90% throttle once RPM settles. Lower RPM slows and lowers the pitch of the loop, and volume follows throttle. The jet loops `jet_engine.mp3` at its recorded speed and pitch. `explosion.mp3` plays once per crash. Sound Off stops both effects; pausing stops the engine loop. Synthesized wind remains airspeed-sensitive.

Direct-file playback uses HTML audio so local media is not silenced by Web Audio media-element CORS restrictions.

## Build and checks

`npm run build` rebuilds `game.bundle.js` and its source map after changes to `game.js`, `flight.js`, `aerodynamics.js`, or `world.js`.

`npm test` runs coefficient/force/moment checks, trim and recovery scenarios, timestep convergence, takeoff/landing/taxi checks, control-surface geometry checks, and browser checks over both HTTP and direct-file launches. The browser checks cover animated controls, E/R rudder, trim, flap stops, camera movement, both airports, engine/crash playback, and mobile controls. Installed Chrome and the workspace Playwright installation are used.

The player fuselage wraps the supplied Image 097.png as a repeating image texture (eight tiles along the hull, five around it, blended at 70% opacity over silver). The image is embedded locally in hull-pattern.js so the texture also loads when opening index.html directly. Nose and tail caps use planar UVs.

The pattern covers the fixed wings, stabilizers, struts, and gear. Flaps, ailerons, elevators, and rudder use plain silver skin. Red wingtips meet the wing at a shared boundary without overlapping surface layers.

## Scenery selection

The seven thumbnails beneath Sound and Camera select Overcast, Alpine Valley, Golden Sunrise, Rose Dawn, Spring Alpine, Mountain Sunset, and Night. There is one choice per distinct reference scene, with simple illustrated thumbnails. The new scenes change the sky, clouds, lighting, landscape colors, river, and distant mountain backdrop. Overcast restores the default valley palette with a grayer, softly clouded sky. Switching scenery preserves the aircraft state and airport layout; the selection survives restarts within the session. Use Tab and Enter to select scenery; selection returns focus to flight and the arrow keys keep controlling the aircraft.

`npm run test:scenery` checks all seven thumbnails and themes over HTTP and direct-file launches, default-scenery restoration, unchanged flight state, keyboard selection, restart persistence, and the mobile layout. Add `-- --screenshots` to save reference screenshots.

Alpine includes yellow, white, and violet wildflower patches grounded on the terrain and kept off the paved airport surfaces. Sunrise and Sunset place a low sun behind the distant ridges, with a broad warm horizon glow.

Distant ridges have darker terrain shading and reduced atmospheric washout in every scenery mode.

The Jet option is a separate swept-wing aircraft based on the supplied blueprint, with a pointed nose, flush canopy, twin recessed side intakes, single fin, and rear exhaust. It has its own swept-wing flight model, a fixed mass of 5,600 kg, and afterburner. The last 12% of the throttle range engages afterburner. Aircraft choice persists through restart. In the jet, use Jet Flight Dynamics to the right of the light switches to select Cessna, 50/50, or Jet response. The setting persists through restart. The aircraft, instruments, and gear controls stay in jet configuration. In Cessna mode the jet uses twice the Cessna's airspeed scale, and the midpoint blends that faster response with the jet model. With flaps and gear up, the in-flight level-flight tips are 158, 172, and 250 KIAS.

Night scenery adds a blue moonlit sky, cloud cover, darkened fields and reflected light. Aircraft and runway lights remain visible. The jet uses a 2x airborne travel/airspeed boost with Cessna-style aerodynamic response, plus 5x thrust; taxi speed is unboosted. Selecting either Cessna restores normal speed and thrust.

The jet fuselage has a raised, wider spine blending into a sloped windshield and canopy, a swept fin leading edge, shorter landing gear, purple exhaust glow, and a white belly lamp mounted just ahead of the engine with 15 mm clearance.

Jet navigation uses matching green cockpit glass. The manual gear switch sits immediately to the right of NAV LIGHTS in the cockpit. Gear starts retracting automatically 10 seconds after liftoff when the pilot has not set it manually (main wheels fold under the wings and the nose gear folds aft) and starts extending automatically when descending below 12 m above ground at 240 KIAS or slower. It is down on ground contact. Deployed tires align with the runway pavement. The purple engine core is recessed inside the nozzle.

Cessna wingtip outlines are square from above, with flat outer end faces and rounding confined to the narrow front leading edge. The jet nose upper profile is straight, and the two oval intakes are recessed so their outer halves remain visible.

Jet horizontal tail fins use the narrowed swept trapezoid outline, with straight outer tips, while retaining their elevator hinges. The jet rotates at about 161 KIAS. Climb at 300 to 350 KIAS or Mach 0.85 at altitude. Cruise near Mach 0.80. For final approach, aim for 155 to 175 KIAS and a green AoA indexer circle near 15.8 units. Gear extension is available at or below 240 KIAS and flap extension at or below 220 KIAS.

Jet retraction folds the nose gear aft and draws both folded main-gear assemblies inward into the fuselage bays. All tires, hubs, and struts are enclosed and hidden once retraction completes; they return during extension and reset fully down on ground contact.

The jet exhaust uses a thick annular rim centered on the body's vertical midline. The upper and lower aft fuselage taper straight into the engine mount from the middle of the tail section. The purple core remains recessed inside the opening.

The jet intake fairings blend into the fuselage about one-third of the way back along the wing roots. Its wing navigation lights and white strobes sit half recessed into their mounting surfaces. Purple exhaust uses a stronger violet core, inner-rim illumination and a soft outer halo, with its source kept inside the nozzle.

Both airports have white runway edge lights, directional green threshold/red end lights, blue lights around the existing taxi connectors and aprons, four-box approach PAPIs for each runway direction, and rotating green/white civilian beacons on their towers. Illumination switches on in Sunrise, Sunset and Night, and off in the other scenery modes. PAPI colors follow the viewing angle around a nominal three-degree path. Lights use batched points and glow sprites, without adding hundreds of real-time light sources. Run `npm run test:airport-lights` to check behavior and browser integration.

Both Cessna liveries have landing lights on the two wing leading edges and lower nose. Three actual spotlights aim forward and down to illuminate the runway, following the aircraft attitude in every camera view. The jet has a matching pair of underwing lamps and one under the nose. The lamps and beams pick up the color of each scene’s sunlight or moonlight. Only the active aircraft can project runway beams. Run `npm run test:landing-lights` for tint, aim, switching, cockpit visibility and rendered illumination checks.

The gauge panel and physical cockpit have Runway, Landing, and Strobes switches, all off by default. Runway Lights makes the landing lamps on the active aircraft glow. Landing Lights also casts runway beams. Preferences persist when switching aircraft or restarting. Three synchronized white strobes sit at the wingtips and on the underside of the rear fuselage. On the Cessnas, the rear strobe sits just forward of the steady white light. Two 30 ms flashes separated by a 100 ms dark gap are followed by 1.35 seconds dark (a 1.51 second cycle). Red/green navigation lights remain steady and each Cessna?s red beacon keeps its own cadence. Runway edge, threshold/end and PAPI glows are at half their initial brightness.

The volume slider beneath Sound adjusts the engine, wind, stall horn and crash sound together, including direct-file launches. Zero volume mutes every source. Selected Cloudrest town houses have warm glowing windows on the street and airport-facing walls during Dawn, Sunrise, Sunset and Night. Strobe centers are fitted exactly to the wing outer edge and rear underside surface so half each sphere is recessed.


Strobe animation advances one visible phase per rendered frame, preventing a 30 ms burst from being skipped at lower frame rates. At low FPS, flashes last at least one frame; the 100 ms intra-pair gap and 1.35 second inter-pair pause are minimums.

Night scenery automatically gives the gauges, physical cockpit, map and buttons a darker warm-amber theme; returning to another scenery restores the daytime interface. Every hangar has two warm downward/outward doorway floodlights, mounted inside the opening under the lintel. A taller floodlight post near Cloudrest Hangar 02 lights a wider apron/taxiway area. These floods run in Dawn, Sunrise, Sunset and Night, and remain off in daylight scenery.

Viewed from above with north at 12 o'clock, Sunrise keeps its original direction and Sunset comes from 5:30 (165 degrees). Both retain their low horizon elevation and matching directional light/shadows.


Slow grass taxiing is supported at both airports: reduced rough-ground rolling resistance lets low power move the plane, and a five-knot ground-speed governor keeps taxiing at walking pace. Steering, braking and returning to pavement remain available. Fast off-pavement excursions still crash, and takeoff/landing still require a runway. The HUD identifies grass taxiing and its speed limit.

Both airports now have matching roof-height taxiway floodlight posts. Ridgeview's post stands near the hangar and points outward over its apron. Paired doorway floods aim slightly inward for overlapping pools at the center.
