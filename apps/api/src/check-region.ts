import { checkRegions } from "./lib/deploy-region";

// Run on every deploy (`build`): it stops if the database isn't next to the server.
checkRegions(process.env.DATABASE_URL);
