import type { CatalogProductDetail } from "./catalog";

// What each kind of product does, in plain words. First match wins, so specific names come first.
// Keep gas groups, zones, temperature classes and approvals out: those depend on the certificate.
const purposes: [RegExp, string][] = [
  [/petroleum coke/i, "Petroleum coke for industrial use."],
  // Spares
  [/led driver/i, "Spare driver that supplies steady power to our LED light fittings."],
  [/led module/i, "Spare LED module to restore the light output of our fittings."],
  [/led kit/i, "Ready-to-fit LED kit for renewing an existing light fitting."],
  [/led 5050/i, "Spare 5050 LEDs for our multi LED light fittings."],
  [/thermal interface/i, "Heat sink paste that carries heat away from the LED module."],
  [/circuit assembly/i, "Spare electronic circuit for our indicators, torches and timers."],
  [/emergency light battery/i, "Spare battery that keeps the emergency light working in a power cut."],
  [/frp canopy/i, "Fibreglass canopy that shields the push button station from rain and dust."],
  [/pvc hood/i, "PVC hood that covers the cable gland against water and dust."],
  [/fan blade/i, "Spare blade to restore the air flow of our fans."],
  [/fan guard/i, "Spare guard that keeps hands and objects clear of the fan blade."],
  [/fan regulator/i, "Spare regulator for setting the speed of the wall fan."],
  [/fitting glass/i, "Spare glass for our hand lamp, bulkhead and older light fittings."],
  [/well glass guard/i, "Spare wire guard that protects the glass from knocks."],
  [/mild steel box/i, "Spare mild steel box for push button and rotary switch units."],
  [/panel indicator lamp/i, "Spare lamp that shows the running status on a panel."],
  [/push button assembly/i, "Spare push button parts, including contacts and emergency push."],
  [/lamp cable box/i, "Spare cable box for wiring the reactor vessel lamp."],
  [/switch knob/i, "Spare knob for our rotary switches."],
  [/socket cap/i, "Spare cap that closes the socket when the plug is out."],
  [/brass part/i, "Spare brass contact part for our sockets."],
  [/spare element/i, "Spare NO and NC contact elements for push buttons and switches."],
  [/louvers/i, "Spare louvers that close the fan opening when it is not running."],
  [/brake cover/i, "Cover that encloses the motor brake."],
  [/plate/i, "Spare plate for our well glass light fittings."],
  [/uv tube/i, "Spare UV tube for our tube light fittings."],
  [/replacement switch/i, "Spare switch insert for rotary, selector and limit switch units."],
  // Accessories
  [/sc type|metric cable gland|stainless steel cable gland/i, "Holds and seals the cable where it enters the equipment."],
  [/npt cable gland/i, "Holds and seals the cable at entries with an NPT thread."],
  [/gland/i, "Holds and seals the cable where it enters the enclosure."],
  [/stopping plug/i, "Closes an unused cable entry so the enclosure stays sealed."],
  [/thread reducer/i, "Fits a smaller gland or conduit into a larger cable entry."],
  [/clamp/i, "Connects a vehicle, drum or vessel to earth through a spiral cable."],
  [/rtd/i, "Senses temperature in tanks, pipes and machines for a remote display."],
  [/air curtain/i, "Blows a steady sheet of air across a doorway to keep dust and insects out."],
  [/plug top/i, "Matching plug for our switch socket units."],
  // Lighting
  [/insect killer/i, "Attracts and traps flying insects on a replaceable glue board."],
  [/torch/i, "Portable rechargeable torch for inspection and maintenance rounds."],
  [/hand lamp/i, "Portable lamp with a handle and guard for close inspection work."],
  [/exit light/i, "Marks the way out and lights the exit during a power cut."],
  [/emergency light/i, "Switches on by itself to give light during a power cut."],
  [/reactor vessel/i, "Fits on a sight glass to light the inside of a reactor or vessel."],
  [/well glass enclosure/i, "Well glass body and glass, ready for your choice of lamp."],
  [/well glass/i, "All-round light under a clear glass and guard for plant and process areas."],
  [/street/i, "Wide, even light for plant roads, yards and boundary walls."],
  [/floodlight enclosure/i, "Floodlight body, ready for your choice of LED module."],
  [/flood/i, "Strong, wide beam for large work areas, yards and building fronts."],
  [/twin-tube/i, "Two tubes in one fitting for bright, even light over work areas."],
  [/tube light/i, "Long, even light for work areas, corridors and process rooms."],
  [/t\/o\)/i, "Recessed ceiling light that opens from the top for service."],
  [/b\/o\)|bottom openable/i, "Recessed ceiling light that opens from below for easy service."],
  [/square bulk/i, "Square recessed light that sits flat with the ceiling."],
  [/bulk ?head/i, "Compact light for walls, ceilings and low-height areas."],
  [/light fitting/i, "Multi LED light fitting for general plant lighting."],
  // Alarms, earthing and instruments
  [/hooter with flasher/i, "Sounds an alarm and flashes a light, with an acknowledge button."],
  [/hooter/i, "Loud alarm to warn people working in the area."],
  [/call point/i, "Lets anyone raise the fire alarm by hand in an emergency."],
  [/smoke detector/i, "Housing that protects a smoke detector."],
  [/speaker/i, "Housing that protects a speaker for announcements and alarms."],
  [/static discharge/i, "Removes static charge from a person before entering the area."],
  [/earthing relay/i, "Checks the earth connection and warns when it is lost."],
  [/earth detector/i, "Checks that equipment or a tanker is properly earthed."],
  [/temperature controller/i, "Shows the temperature and switches the process at the set value."],
  [/temperature indicator/i, "Shows the process temperature on a clear digital display."],
  [/rpm/i, "Shows the running speed of a motor or machine."],
  [/clock/i, "Clear digital time display for plant and production areas."],
  [/telephone/i, "Telephone in a protected body for calls from the plant floor."],
  // Fans
  [/pedestal fan/i, "Free-standing fan that can be moved to where air is needed."],
  [/wall-mounted fan/i, "Wall fan that keeps air moving without using floor space."],
  [/tube axial/i, "Moves air through a duct or wall opening."],
  [/exhaust fan/i, "Draws out hot air and fumes to keep the area ventilated."],
  // Enclosures and panels
  [/proximity/i, "Housing that protects a proximity switch."],
  [/round junction box/i, "Round box for joining and branching cables, with threaded entries."],
  [/junction box/i, "Rectangular box for joining and branching cables."],
  [/3 chamber/i, "Three chambers in one unit for switches, push buttons and a meter."],
  [/panel enclosure/i, "Houses switchgear, meters and controls in one protected box."],
  [/local control/i, "Lets the operator control a machine from right beside it."],
  [/stop-forward-reverse/i, "Runs a motor forward, in reverse or stops it from one station."],
  [/control station/i, "Brings the display, push buttons and switches into one panel."],
  // Switchgear
  [/mcb socket/i, "Socket with a built-in MCB for overload and short circuit protection."],
  [/mcb/i, "Houses MCBs with push buttons or switches on the cover."],
  [/socket transformer/i, "Transformer and socket in one unit for low voltage tools and lamps."],
  [/socket/i, "Switch and socket in one unit for connecting portable equipment."],
  [/dol starter/i, "Starts, stops and protects a motor connected direct on line."],
  [/star-delta/i, "Starts larger motors with less starting current."],
  [/limit switch/i, "Senses the position of a moving machine part and switches the circuit."],
  [/touch switch/i, "Switches a circuit with a light touch."],
  [/indicator lamp/i, "Two lamps that show the running status at a glance."],
  [/rotary/i, "Turns a circuit on or off by hand with a firm, clear position."],
  [/start-stop/i, "Starts and stops a motor or machine from one station."],
  [/stop push/i, "Stops a motor or machine quickly with one push."],
  [/start push/i, "Starts a motor or machine with one push."],
  [/push button/i, "Controls a motor or machine at the push of a button."],
];

const material = (value: string | null | undefined) => (value || "").trim()
  .replace(/cast alum(in)?um alloy lm-?6/i, "Cast aluminium LM-6").replace(/^s\.?s\.? ?304$|^stainless steel 304$/i, "Stainless steel 304");

/**
 * A short description for the catalog. Text entered on the website is always used first;
 * otherwise it says what the product does, then its published body material and protection.
 */
export function catalogDescription(product: CatalogProductDetail) {
  const written = product.writtenDescription.trim();
  if (written) return written;
  const purpose = purposes.find(([pattern]) => pattern.test(product.name))?.[1] || "";
  // The stored material is only stated for product bodies, where the record describes what is supplied.
  const body = /accessor|spare/i.test(product.cat) || /clean ?room|\(t\/o\)/i.test(product.name) ? "" : material(product.material);
  const protection = product.protection?.trim() || "";
  const build = body && protection ? `${body} body, ${protection} protection.` : protection ? `${protection} protection.` : body ? `${body} body.` : "";
  return [purpose, build].filter(Boolean).join(" ");
}
