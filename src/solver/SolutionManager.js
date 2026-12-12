import solver from './Solver.js';
import CubeStateConverter from './CubeStateConverter.js';
import MoveParser from './MoveParser.js';
import { generateId } from '../utils/helpers.js';
import solveHistory from '../storage/SolveHistory.js';

class SolutionManager {
  /**
   * Generates a solution object for a given logical CubeState.
   * @param {CubeState} cubeState - The current logical state.
   * @returns {Promise<Object>} Solution object.
   */
  async generateSolution(cubeState) {
    try {
      const initialState = cubeState.clone();

      // Ensure solver tables are initialized
      await solver.init();

      // Yield to DOM event loop so UI paints and animations complete smoothly before CPU calculation
      await new Promise(resolve => setTimeout(resolve, 30));

      // 1. Convert color state to facelet-symbol string (U, R, F, D, L, B)
      const faceletString = CubeStateConverter.toFaceletString(initialState);
      
      // 2. Generate solution using the wrap solver
      const notation = solver.solve(faceletString);
      
      // 3. Parse move tokens into an array
      const moves = MoveParser.parse(notation);
      
      const result = initialState.clone();
      result.applyMoves(moves);
      if (!result.isSolved()) {
        throw new Error('Solver moves do not solve the original cube state');
      }

      // Calculate estimated duration (~0.35s per single turn)
      const estimatedDuration = Number((moves.length * 0.35).toFixed(1));

      const solution = {
        id: generateId('solve'),
        createdAt: new Date().toISOString(),
        initialState: initialState.faces,
        notation,
        moves,
        moveCount: moves.length,
        estimatedDuration
      };

      // Persist to history
      solveHistory.add(solution);

      return solution;
    } catch (error) {
      console.error('Failed to generate solution:', error);
      throw error;
    }
  }
}

const solutionManager = new SolutionManager();
export default solutionManager;
