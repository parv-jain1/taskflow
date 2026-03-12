/**
 * Task Routes — /api/tasks
 * All routes require JWT authentication.
 */

const express  = require('express');
const {
  getTasks, getTask, createTask, updateTask, deleteTask,
  bulkAction, toggleSubtask, duplicateTask,
} = require('../controllers/taskController');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

router.route('/')
  .get(getTasks)
  .post(createTask);

router.patch('/bulk', bulkAction);

router.route('/:id')
  .get(getTask)
  .put(updateTask)
  .delete(deleteTask);

router.post('/:id/duplicate',              duplicateTask);
router.patch('/:id/subtasks/:subtaskId',   toggleSubtask);

module.exports = router;
