import Svg, { Circle, G, Path, Rect } from "react-native-svg";

// Invloo's logo, as the website's (components/invloo-logo.tsx). Its brand colours, not the
// theme's: it's another app's mark.
const BIRD =
	"M 422 518 C 395 495, 345 420, 322 365 L 429 250 C 436 262, 440 272, 442 282 L 520 222 C 522 240, 524 260, 525 280 L 605 230 C 600 248, 598 266, 599 284 M 599 284 C 640 262, 690 268, 718 312 L 735 338 C 705 350, 685 375, 672 405 C 655 455, 640 485, 618 505 C 590 532, 560 550, 525 553 C 490 555, 450 545, 422 518 M 427 262 C 433 310, 445 365, 468 400 C 500 448, 545 485, 593 515 M 508 252 C 509 310, 518 368, 535 400 C 550 430, 562 458, 569 485 M 583 262 C 579 310, 580 370, 586 415 C 589 445, 590 462, 590 477 M 599 284 C 590 330, 592 400, 600 440 C 605 465, 611 480, 617 493 M 350 435 L 293 480 L 408 548 L 422 518";

export function InvlooLogo({ size }: { size: number }) {
	return (
		<Svg width={size} height={size} viewBox="0 0 512 512" accessible={false}>
			<Rect width={512} height={512} rx={116} fill="#0f3fae" />
			<G
				transform="translate(256 256) scale(0.92) translate(-514 -388)"
				fill="none"
				stroke="#fff"
				strokeWidth={34}
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<Path d={BIRD} />
				<Circle cx={655} cy={327} r={24} fill="#fff" stroke="none" />
			</G>
		</Svg>
	);
}
